// [LAYER: PLUMBING]
//! Pure, `#![forbid(unsafe_code)]`-compatible Slicing-by-8 IEEE-802.3 CRC32
//! with compile-time `T4` KAT verification (`crc32_const(b"123456789") == 0xCBF4_3926`).

const IEEE_POLY_REFLECTED: u32 = 0xEDB8_8320;

const fn build_slicing_by_8_tables() -> [[u32; 256]; 8] {
    let mut tables = [[0u32; 256]; 8];
    let mut i = 0usize;
    while i < 256 {
        let mut crc = i as u32;
        let mut bit = 0;
        while bit < 8 {
            if (crc & 1) != 0 {
                crc = (crc >> 1) ^ IEEE_POLY_REFLECTED;
            } else {
                crc >>= 1;
            }
            bit += 1;
        }
        tables[0][i] = crc;
        i += 1;
    }

    let mut t = 1usize;
    while t < 8 {
        let mut j = 0usize;
        while j < 256 {
            let prev = tables[t - 1][j];
            tables[t][j] = (prev >> 8) ^ tables[0][(prev & 0xFF) as usize];
            j += 1;
        }
        t += 1;
    }
    tables
}

const CRC32_SLICING_8: [[u32; 256]; 8] = build_slicing_by_8_tables();

/// Compile-time IEEE-802.3 CRC32 reference function (enables `const` `T4` proofs).
pub const fn crc32_const(data: &[u8]) -> u32 {
    let mut crc = 0xFFFF_FFFFu32;
    let mut i = 0usize;
    while i < data.len() {
        let idx = ((crc ^ (data[i] as u32)) & 0xFF) as usize;
        crc = (crc >> 8) ^ CRC32_SLICING_8[0][idx];
        i += 1;
    }
    !crc
}

// T4 compile-time KAT proof: ISO 3309 / IEEE 802.3 check value for ASCII "123456789".
const _: () = assert!(crc32_const(b"123456789") == 0xCBF4_3926);

/// Updates an IEEE-802.3 CRC32 checksum using parallel Slicing-by-8 (zero unsafe, zero allocs).
#[inline]
pub fn crc32_update(prev_crc: u32, data: &[u8]) -> u32 {
    let mut crc = !prev_crc;
    let mut chunks = data.chunks_exact(8);
    for chunk in &mut chunks {
        let lo = u32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]) ^ crc;
        let hi = u32::from_le_bytes([chunk[4], chunk[5], chunk[6], chunk[7]]);
        crc = CRC32_SLICING_8[7][(lo & 0xFF) as usize]
            ^ CRC32_SLICING_8[6][((lo >> 8) & 0xFF) as usize]
            ^ CRC32_SLICING_8[5][((lo >> 16) & 0xFF) as usize]
            ^ CRC32_SLICING_8[4][((lo >> 24) & 0xFF) as usize]
            ^ CRC32_SLICING_8[3][(hi & 0xFF) as usize]
            ^ CRC32_SLICING_8[2][((hi >> 8) & 0xFF) as usize]
            ^ CRC32_SLICING_8[1][((hi >> 16) & 0xFF) as usize]
            ^ CRC32_SLICING_8[0][((hi >> 24) & 0xFF) as usize];
    }
    for &b in chunks.remainder() {
        crc = (crc >> 8) ^ CRC32_SLICING_8[0][((crc ^ u32::from(b)) & 0xFF) as usize];
    }
    !crc
}

/// Computes the IEEE-802.3 CRC32 checksum of `data` in a single Slicing-by-8 pass.
#[inline]
pub fn crc32_ieee(data: &[u8]) -> u32 {
    crc32_update(0, data)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slicing_by_8_matches_const_reference_across_all_alignments() {
        assert_eq!(crc32_ieee(b"123456789"), 0xCBF4_3926);
        let mut buf = [0u8; 258];
        for (i, slot) in buf.iter_mut().enumerate() {
            *slot = ((i * 131 + 17) & 0xFF) as u8;
        }
        for len in 0..=257 {
            assert_eq!(crc32_ieee(&buf[..len]), crc32_const(&buf[..len]));
        }
        // Multi-part streaming parity
        let full = crc32_ieee(&buf[..193]);
        let streamed = crc32_update(crc32_update(0, &buf[..77]), &buf[77..193]);
        assert_eq!(full, streamed);
    }
}
