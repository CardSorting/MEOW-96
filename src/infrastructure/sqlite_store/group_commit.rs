// [LAYER: INFRASTRUCTURE]
//! Opportunistic Leader-Follower Group-Commit WAL Writer (`RocksDB WriteThread` / PostgreSQL
//! group-commit / HEAV3NS-MICRO WAL pattern) for `SqliteStoreHandle`.
//!
//! - At `C=1` (uncontended): zero `Box`, zero `Arc`, zero `Condvar`, zero `SAVEPOINT` overhead.
//! - At `C>=2` (contended): arriving writers coalesce up to `MAX_GROUP_COMMIT_BATCH` operations
//!   into ONE single SQLite `BEGIN IMMEDIATE ... COMMIT` transaction with strict per-op
//!   `SAVEPOINT` ACID error isolation and deterministic leader handoff (zero lost wakeups).

use std::collections::VecDeque;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::Arc;

use parking_lot::{Condvar, Mutex};
use rusqlite::Connection;

use crate::domain::interfaces::CommerceError;
use crate::infrastructure::sqlite_store::sqlite_err;

const MAX_GROUP_COMMIT_BATCH: usize = 32;
const MAX_PENDING_QUEUE: usize = 1_024;

type ErasedWriteWork = Box<dyn FnOnce(&Connection) -> Result<(), CommerceError> + Send>;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct GroupCommitStats {
    pub batches_committed: u64,
    pub ops_committed: u64,
    pub max_batch_seen: usize,
}

enum SlotState {
    Waiting,
    PromotedToLeader(ErasedWriteWork),
    Done(Result<(), CommerceError>),
}

struct FollowerSlot {
    state: Mutex<SlotState>,
    cvar: Condvar,
}

struct PendingFollower {
    work: Option<ErasedWriteWork>,
    slot: Arc<FollowerSlot>,
}

#[derive(Default)]
struct GroupQueue {
    leader_active: bool,
    pending: VecDeque<PendingFollower>,
    stats: GroupCommitStats,
}

/// Panic-safe RAII rollback guard for an open SQLite `BEGIN IMMEDIATE` transaction.
struct TxGuard<'a> {
    conn: &'a Connection,
    active: bool,
}

impl<'a> TxGuard<'a> {
    fn begin_immediate(conn: &'a Connection) -> Result<Self, CommerceError> {
        conn.execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| sqlite_err("group_commit begin immediate", e))?;
        Ok(Self { conn, active: true })
    }

    fn commit(mut self) -> Result<(), CommerceError> {
        let res = self.conn.execute_batch("COMMIT;");
        if res.is_ok() {
            self.active = false;
        }
        // On `Err`, `self.active` stays `true` so `TxGuard::drop` executes `ROLLBACK;`
        // and never returns a wedged in-transaction connection to the writer mutex.
        res.map_err(|e| sqlite_err("group_commit commit", e))
    }

    fn mark_externally_rolled_back(&mut self) {
        self.active = false;
    }

    fn rollback(mut self) {
        if self.active {
            self.active = false;
            let _ = self.conn.execute_batch("ROLLBACK;");
        }
    }
}

impl Drop for TxGuard<'_> {
    fn drop(&mut self) {
        if self.active {
            self.active = false;
            let _ = self.conn.execute_batch("ROLLBACK;");
        }
    }
}

/// Panic-safe RAII guard ensuring `leader_active` is ALWAYS handed off or cleared on exit/unwind.
struct LeaderHandoffGuard<'a> {
    queue: &'a Mutex<GroupQueue>,
    armed: bool,
}

impl<'a> LeaderHandoffGuard<'a> {
    fn new(queue: &'a Mutex<GroupQueue>) -> Self {
        Self { queue, armed: true }
    }

    fn finish_and_handoff(mut self, committed_ops: usize) {
        self.armed = false;
        handoff_or_release_leader(self.queue, committed_ops);
    }
}

impl Drop for LeaderHandoffGuard<'_> {
    fn drop(&mut self) {
        if self.armed {
            self.armed = false;
            handoff_or_release_leader(self.queue, 0);
        }
    }
}

fn handoff_or_release_leader(queue: &Mutex<GroupQueue>, committed_ops: usize) {
    let promote: Option<(Arc<FollowerSlot>, ErasedWriteWork)> = {
        let mut q = queue.lock();
        if committed_ops > 0 {
            q.stats.batches_committed = q.stats.batches_committed.saturating_add(1);
            q.stats.ops_committed = q.stats.ops_committed.saturating_add(committed_ops as u64);
            if committed_ops > q.stats.max_batch_seen {
                q.stats.max_batch_seen = committed_ops;
            }
        }
        if let Some(mut next) = q.pending.pop_front() {
            // Keep `leader_active = true` across deterministic handoff (zero thundering herd,
            // mathematically impossible lost wakeup).
            next.work.take().map(|w| (next.slot, w))
        } else {
            q.leader_active = false;
            None
        }
    };
    if let Some((slot, work)) = promote {
        let mut st = slot.state.lock();
        *st = SlotState::PromotedToLeader(work);
        slot.cvar.notify_one();
    }
}

/// Panic-safe RAII guard waking any drained, in-progress, or remaining followers with an
/// error if the leader unwinds unexpectedly before delivering post-commit outcomes.
struct DrainedFollowerGuard {
    slots: Vec<(Arc<FollowerSlot>, Result<(), CommerceError>)>,
    current: Option<Arc<FollowerSlot>>,
    unexecuted: VecDeque<PendingFollower>,
}

impl DrainedFollowerGuard {
    fn new(unexecuted: VecDeque<PendingFollower>) -> Self {
        Self {
            slots: Vec::with_capacity(unexecuted.len()),
            current: None,
            unexecuted,
        }
    }

    fn deliver_all(mut self, commit_res: Result<(), &CommerceError>) {
        match commit_res {
            Ok(()) => {
                for (slot, res) in self.slots.drain(..) {
                    let mut st = slot.state.lock();
                    *st = SlotState::Done(res);
                    slot.cvar.notify_one();
                }
            }
            Err(commit_err) => {
                let msg = commit_err.to_string();
                for (slot, _) in self.slots.drain(..) {
                    let mut st = slot.state.lock();
                    *st = SlotState::Done(Err(CommerceError::Internal(msg.clone())));
                    slot.cvar.notify_one();
                }
                if let Some(cur) = self.current.take() {
                    let mut st = cur.state.lock();
                    *st = SlotState::Done(Err(CommerceError::Internal(msg.clone())));
                    cur.cvar.notify_one();
                }
                while let Some(pf) = self.unexecuted.pop_front() {
                    let mut st = pf.slot.state.lock();
                    *st = SlotState::Done(Err(CommerceError::Internal(msg.clone())));
                    pf.slot.cvar.notify_one();
                }
            }
        }
    }
}

impl Drop for DrainedFollowerGuard {
    fn drop(&mut self) {
        for (slot, _) in self.slots.drain(..) {
            let mut st = slot.state.lock();
            *st = SlotState::Done(Err(CommerceError::Internal(
                "sqlite group commit leader aborted".to_string(),
            )));
            slot.cvar.notify_one();
        }
        if let Some(cur) = self.current.take() {
            let mut st = cur.state.lock();
            *st = SlotState::Done(Err(CommerceError::Internal(
                "sqlite group commit leader aborted".to_string(),
            )));
            cur.cvar.notify_one();
        }
        while let Some(pf) = self.unexecuted.pop_front() {
            let mut st = pf.slot.state.lock();
            *st = SlotState::Done(Err(CommerceError::Internal(
                "sqlite group commit leader aborted".to_string(),
            )));
            pf.slot.cvar.notify_one();
        }
    }
}

/// Shared opportunistic group-commit coordinator attached to a `SqliteStoreHandle`.
pub(crate) struct GroupCommitCoordinator {
    queue: Mutex<GroupQueue>,
}

impl GroupCommitCoordinator {
    pub(crate) fn new() -> Self {
        Self {
            queue: Mutex::new(GroupQueue::default()),
        }
    }

    pub(crate) fn stats(&self) -> GroupCommitStats {
        self.queue.lock().stats
    }

    /// Executes a transactional SQLite write op inside an opportunistic group-commit batch.
    /// Guarantees strict serializability and per-op ACID error isolation via `SAVEPOINT`.
    pub(crate) fn execute<T, F>(
        &self,
        writer: &Mutex<Connection>,
        op: F,
    ) -> Result<T, CommerceError>
    where
        F: FnOnce(&Connection) -> Result<T, CommerceError> + Send + 'static,
        T: Send + 'static,
    {
        // Fast path: attempt to become leader without any heap allocation.
        let mut op_opt = Some(op);
        let follower_slot: Option<Arc<FollowerSlot>> = {
            let mut q = self.queue.lock();
            if !q.leader_active {
                q.leader_active = true;
                None
            } else if q.pending.len() >= MAX_PENDING_QUEUE {
                // Bounded queue saturation fallback: run standalone serialized on `writer` lock.
                drop(q);
                return Self::execute_standalone(writer, op_opt.take().expect("op"));
            } else {
                let slot = Arc::new(FollowerSlot {
                    state: Mutex::new(SlotState::Waiting),
                    cvar: Condvar::new(),
                });
                let result_box: Arc<Mutex<Option<T>>> = Arc::new(Mutex::new(None));
                let result_out = Arc::clone(&result_box);
                let work_fn = op_opt.take().expect("op");
                let erased: ErasedWriteWork = Box::new(move |conn: &Connection| {
                    let val = work_fn(conn)?;
                    *result_out.lock() = Some(val);
                    Ok(())
                });
                q.pending.push_back(PendingFollower {
                    work: Some(erased),
                    slot: Arc::clone(&slot),
                });
                drop(q);
                return Self::wait_as_follower(self, writer, slot, result_box);
            }
        };

        debug_assert!(follower_slot.is_none());
        let leader_op = op_opt.take().expect("leader op");
        self.run_as_leader(writer, leader_op)
    }

    fn execute_standalone<T, F>(writer: &Mutex<Connection>, op: F) -> Result<T, CommerceError>
    where
        F: FnOnce(&Connection) -> Result<T, CommerceError>,
    {
        let conn = writer.lock();
        let tx = TxGuard::begin_immediate(&conn)?;
        match op(&conn) {
            Ok(val) => {
                tx.commit()?;
                Ok(val)
            }
            Err(err) => {
                tx.rollback();
                Err(err)
            }
        }
    }

    fn wait_as_follower<T>(
        &self,
        writer: &Mutex<Connection>,
        slot: Arc<FollowerSlot>,
        result_box: Arc<Mutex<Option<T>>>,
    ) -> Result<T, CommerceError> {
        let promoted_work: Option<ErasedWriteWork> = {
            let mut st = slot.state.lock();
            loop {
                match std::mem::replace(&mut *st, SlotState::Waiting) {
                    SlotState::Waiting => {
                        slot.cvar.wait(&mut st);
                    }
                    SlotState::Done(res) => {
                        res?;
                        return result_box.lock().take().ok_or_else(|| {
                            CommerceError::Internal(
                                "sqlite group commit missing follower result".to_string(),
                            )
                        });
                    }
                    SlotState::PromotedToLeader(work) => {
                        break Some(work);
                    }
                }
            }
        };

        let work = promoted_work.expect("promoted work");
        self.run_as_leader(writer, work)?;
        result_box.lock().take().ok_or_else(|| {
            CommerceError::Internal(
                "sqlite group commit missing promoted leader result".to_string(),
            )
        })
    }

    fn run_as_leader<T, F>(&self, writer: &Mutex<Connection>, op: F) -> Result<T, CommerceError>
    where
        F: FnOnce(&Connection) -> Result<T, CommerceError>,
    {
        let handoff = LeaderHandoffGuard::new(&self.queue);
        let mut committed_count = 0usize;
        let outcome = {
            let conn = writer.lock();
            let mut tx = TxGuard::begin_immediate(&conn)?;

            // Execute Leader's own operation directly (zero SAVEPOINT overhead on solo C=1).
            let leader_val = match op(&conn) {
                Ok(v) => v,
                Err(err) => {
                    tx.rollback();
                    drop(conn);
                    handoff.finish_and_handoff(0);
                    return Err(err);
                }
            };

            // Opportunistically drain queued followers that arrived during setup/leader execution.
            let drained: VecDeque<PendingFollower> = {
                let mut q = self.queue.lock();
                let n = q
                    .pending
                    .len()
                    .min(MAX_GROUP_COMMIT_BATCH.saturating_sub(1));
                let mut batch = VecDeque::with_capacity(n);
                for _ in 0..n {
                    if let Some(pf) = q.pending.pop_front() {
                        batch.push_back(pf);
                    }
                }
                batch
            };

            if drained.is_empty() {
                tx.commit()?;
                committed_count = 1;
                Ok(leader_val)
            } else {
                let mut guard = DrainedFollowerGuard::new(drained);
                let mut succeeded_followers = 0usize;
                let mut outer_aborted: Option<CommerceError> = None;

                while let Some(mut pf) = guard.unexecuted.pop_front() {
                    let Some(work) = pf.work.take() else {
                        continue;
                    };
                    // Track active slot inside `guard` so even a panic outside `catch_unwind`
                    // notifies EVERY remaining follower cleanly on unwind.
                    guard.current = Some(pf.slot);
                    if let Err(sp_err) = conn.execute_batch("SAVEPOINT gc_f;") {
                        let slot = guard.current.take().expect("current slot");
                        let err = sqlite_err("group_commit savepoint", sp_err);
                        if conn.is_autocommit() {
                            guard
                                .slots
                                .push((slot, Err(CommerceError::Internal(err.to_string()))));
                            outer_aborted = Some(err);
                            break;
                        }
                        guard.slots.push((slot, Err(err)));
                        continue;
                    }
                    let exec_res = match catch_unwind(AssertUnwindSafe(|| work(&conn))) {
                        Ok(r) => r,
                        Err(_) => Err(CommerceError::Internal(
                            "sqlite group commit follower panicked".to_string(),
                        )),
                    };
                    match exec_res {
                        Ok(()) => {
                            if let Err(rel_err) = conn.execute_batch("RELEASE SAVEPOINT gc_f;") {
                                let _ = conn.execute_batch(
                                    "ROLLBACK TO SAVEPOINT gc_f; RELEASE SAVEPOINT gc_f;",
                                );
                                let slot = guard.current.take().expect("current slot");
                                let err = sqlite_err("group_commit release savepoint", rel_err);
                                if conn.is_autocommit() {
                                    guard.slots.push((
                                        slot,
                                        Err(CommerceError::Internal(err.to_string())),
                                    ));
                                    outer_aborted = Some(err);
                                    break;
                                }
                                guard.slots.push((slot, Err(err)));
                            } else {
                                succeeded_followers += 1;
                                let slot = guard.current.take().expect("current slot");
                                guard.slots.push((slot, Ok(())));
                            }
                        }
                        Err(op_err) => {
                            let _ = conn.execute_batch(
                                "ROLLBACK TO SAVEPOINT gc_f; RELEASE SAVEPOINT gc_f;",
                            );
                            let slot = guard.current.take().expect("current slot");
                            if conn.is_autocommit() {
                                // SQLite aborted the outer transaction (e.g. SQLITE_FULL/IOERR):
                                // stop immediately so subsequent SAVEPOINTs cannot phantom-commit!
                                let msg = format!("sqlite outer transaction aborted: {op_err}");
                                guard.slots.push((slot, Err(op_err)));
                                outer_aborted = Some(CommerceError::Internal(msg));
                                break;
                            }
                            guard.slots.push((slot, Err(op_err)));
                        }
                    }
                }

                if let Some(abort_err) = outer_aborted {
                    tx.mark_externally_rolled_back();
                    guard.deliver_all(Err(&abort_err));
                    Err(abort_err)
                } else {
                    match tx.commit() {
                        Ok(()) => {
                            committed_count = 1 + succeeded_followers;
                            guard.deliver_all(Ok(()));
                            Ok(leader_val)
                        }
                        Err(commit_err) => {
                            guard.deliver_all(Err(&commit_err));
                            Err(commit_err)
                        }
                    }
                }
            }
        };
        // Writer mutex is ALREADY released here before promoting the next leader.
        handoff.finish_and_handoff(committed_count);
        outcome
    }
}
