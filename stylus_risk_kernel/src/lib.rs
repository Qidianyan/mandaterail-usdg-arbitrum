//! MandateRail USDG — Arbitrum Stylus & Robinhood Chain Rust WASM Risk-Kernel (`IRiskKernel`)
//!
//! Compiles to `wasm32-unknown-unknown` exporting Stylus `user_entrypoint` + `mark_used`
//! wired to Arbitrum Nitro `vm_hooks` (`read_args`, `write_result`, `pay_for_memory_grow`).
//!
//! Implements the exact `IRiskKernel` Solidity ABI:
//! - `kernelVersion() -> (string)`
//! - `evaluatePortfolioRisk(uint16[],int64[],uint256,uint256,uint256,uint256,uint256,uint16,uint16,uint16,uint16)`
//!     `-> (bool approved, uint8 reasonCode, uint32 portfolioVarBps, uint32 drawdownBps, uint32 slippageBps, uint32 maxWeightObservedBps)`
//! - `verifyPolicyMerkleProof(bytes32,bytes32,bytes32[]) -> (bool)`
//! - `verifyEnclaveEd25519(bytes32,bytes,bytes32) -> (bool valid, address derivedSigner)`

pub mod ed25519;
pub mod keccak;
pub mod risk_math;

use ed25519::ed25519_verify;
use keccak::keccak256;
use risk_math::{
    evaluate_portfolio_risk, verify_merkle_proof, RiskEvaluation, MAX_PORTFOLIO_ASSETS,
    REASON_NUMERIC_OVERFLOW,
};

pub const KERNEL_VERSION: &str = "STYLUS-MANDATERAIL-RISK-V2";

/// Computes the 4-byte Solidity ABI function selector.
pub fn selector(sig: &str) -> [u8; 4] {
    let hash = keccak256(sig.as_bytes());
    [hash[0], hash[1], hash[2], hash[3]]
}

/// Derives a deterministic 20-byte EVM address from a 32-byte Ed25519 enclave public key.
pub fn derive_enclave_signer(pubkey: &[u8; 32]) -> [u8; 20] {
    let digest = keccak256(pubkey);
    let mut addr = [0u8; 20];
    addr.copy_from_slice(&digest[12..32]);
    addr
}

fn pad_u64(v: u64) -> [u8; 32] {
    let mut out = [0u8; 32];
    out[24..32].copy_from_slice(&v.to_be_bytes());
    out
}

fn pad_u128(v: u128) -> [u8; 32] {
    let mut out = [0u8; 32];
    out[16..32].copy_from_slice(&v.to_be_bytes());
    out
}

fn pad_i64(v: i64) -> [u8; 32] {
    let mut out = if v < 0 { [0xffu8; 32] } else { [0u8; 32] };
    out[24..32].copy_from_slice(&v.to_be_bytes());
    out
}

fn read_u256_usize(word: &[u8]) -> Option<usize> {
    if word.len() != 32 || word[..24].iter().any(|&b| b != 0) {
        return None;
    }
    let mut low = [0u8; 8];
    low.copy_from_slice(&word[24..32]);
    Some(u64::from_be_bytes(low) as usize)
}

fn read_u256_u16(word: &[u8]) -> Option<u16> {
    if word.len() != 32 || word[..30].iter().any(|&b| b != 0) {
        return None;
    }
    Some(u16::from_be_bytes([word[30], word[31]]))
}

fn read_u256_u128_checked(word: &[u8]) -> Option<u128> {
    if word.len() != 32 || word[..16].iter().any(|&b| b != 0) {
        return None;
    }
    let mut low = [0u8; 16];
    low.copy_from_slice(&word[16..32]);
    Some(u128::from_be_bytes(low))
}

fn read_int64_word(word: &[u8]) -> Option<i64> {
    if word.len() != 32 {
        return None;
    }
    let negative = (word[0] & 0x80) != 0;
    let expected_fill = if negative { 0xff } else { 0x00 };
    if word[..24].iter().any(|&b| b != expected_fill) {
        return None;
    }
    let sign_matches = ((word[24] & 0x80) != 0) == negative;
    if !sign_matches {
        return None;
    }
    let mut low = [0u8; 8];
    low.copy_from_slice(&word[24..32]);
    Some(i64::from_be_bytes(low))
}

fn decode_abi_bytes<'a>(args: &'a [u8], head_offset: usize) -> Option<&'a [u8]> {
    if head_offset + 32 > args.len() {
        return None;
    }
    let dyn_offset = read_u256_usize(&args[head_offset..head_offset + 32])?;
    if dyn_offset + 32 > args.len() {
        return None;
    }
    let len = read_u256_usize(&args[dyn_offset..dyn_offset + 32])?;
    let start = dyn_offset.checked_add(32)?;
    let end = start.checked_add(len)?;
    if end > args.len() {
        return None;
    }
    Some(&args[start..end])
}

fn decode_u16_array(args: &[u8], head_offset: usize, max_len: usize) -> Option<Vec<u16>> {
    if head_offset + 32 > args.len() {
        return None;
    }
    let dyn_offset = read_u256_usize(&args[head_offset..head_offset + 32])?;
    if dyn_offset + 32 > args.len() {
        return None;
    }
    let len = read_u256_usize(&args[dyn_offset..dyn_offset + 32])?;
    if len > max_len {
        return None;
    }
    let start = dyn_offset.checked_add(32)?;
    let byte_len = len.checked_mul(32)?;
    let end = start.checked_add(byte_len)?;
    if end > args.len() {
        return None;
    }
    let mut out = Vec::with_capacity(len);
    for i in 0..len {
        let w = &args[start + i * 32..start + (i + 1) * 32];
        out.push(read_u256_u16(w)?);
    }
    Some(out)
}

fn decode_i64_array(args: &[u8], head_offset: usize, max_len: usize) -> Option<Vec<i64>> {
    if head_offset + 32 > args.len() {
        return None;
    }
    let dyn_offset = read_u256_usize(&args[head_offset..head_offset + 32])?;
    if dyn_offset + 32 > args.len() {
        return None;
    }
    let len = read_u256_usize(&args[dyn_offset..dyn_offset + 32])?;
    if len > max_len {
        return None;
    }
    let start = dyn_offset.checked_add(32)?;
    let byte_len = len.checked_mul(32)?;
    let end = start.checked_add(byte_len)?;
    if end > args.len() {
        return None;
    }
    let mut out = Vec::with_capacity(len);
    for i in 0..len {
        let w = &args[start + i * 32..start + (i + 1) * 32];
        out.push(read_int64_word(w)?);
    }
    Some(out)
}

fn decode_bytes32_array(args: &[u8], head_offset: usize, max_len: usize) -> Option<Vec<[u8; 32]>> {
    if head_offset + 32 > args.len() {
        return None;
    }
    let dyn_offset = read_u256_usize(&args[head_offset..head_offset + 32])?;
    if dyn_offset + 32 > args.len() {
        return None;
    }
    let len = read_u256_usize(&args[dyn_offset..dyn_offset + 32])?;
    if len > max_len {
        return None;
    }
    let start = dyn_offset.checked_add(32)?;
    let byte_len = len.checked_mul(32)?;
    let end = start.checked_add(byte_len)?;
    if end > args.len() {
        return None;
    }
    let mut out = Vec::with_capacity(len);
    for i in 0..len {
        let mut word = [0u8; 32];
        word.copy_from_slice(&args[start + i * 32..start + (i + 1) * 32]);
        out.push(word);
    }
    Some(out)
}

fn encode_risk_eval(ev: &RiskEvaluation) -> Vec<u8> {
    let mut out = Vec::with_capacity(6 * 32);
    out.extend_from_slice(&pad_u64(if ev.approved { 1 } else { 0 }));
    out.extend_from_slice(&pad_u64(ev.reason_code as u64));
    out.extend_from_slice(&pad_u64(ev.portfolio_var_bps as u64));
    out.extend_from_slice(&pad_u64(ev.drawdown_bps as u64));
    out.extend_from_slice(&pad_u64(ev.slippage_bps as u64));
    out.extend_from_slice(&pad_u64(ev.max_weight_observed_bps as u64));
    out
}

fn encode_abi_bool(v: bool) -> Vec<u8> {
    let mut out = vec![0u8; 32];
    if v {
        out[31] = 1;
    }
    out
}

fn encode_verify_ed25519(valid: bool, signer: &[u8; 20]) -> Vec<u8> {
    let mut out = vec![0u8; 64];
    if valid {
        out[31] = 1;
        out[44..64].copy_from_slice(signer);
    }
    out
}

fn encode_abi_string(s: &str) -> Vec<u8> {
    let raw = s.as_bytes();
    let padded_len = ((raw.len() + 31) / 32) * 32;
    let mut out = vec![0u8; 64 + padded_len];
    out[31] = 32;
    out[56..64].copy_from_slice(&(raw.len() as u64).to_be_bytes());
    out[64..64 + raw.len()].copy_from_slice(raw);
    out
}

/// Dispatches raw EVM/Stylus ABI calldata matching `IRiskKernel.sol`.
pub fn dispatch_evm_calldata(calldata: &[u8]) -> Result<Vec<u8>, u8> {
    if calldata.len() < 4 {
        return Err(1);
    }
    let sel = [calldata[0], calldata[1], calldata[2], calldata[3]];
    let args = &calldata[4..];

    let version_sel = selector("kernelVersion()");
    let eval_sel = selector(
        "evaluatePortfolioRisk(uint16[],int64[],uint256,uint256,uint256,uint256,uint256,uint16,uint16,uint16,uint16)",
    );
    let merkle_sel = selector("verifyPolicyMerkleProof(bytes32,bytes32,bytes32[])");
    let ed25519_sel = selector("verifyEnclaveEd25519(bytes32,bytes,bytes32)");

    if sel == version_sel {
        Ok(encode_abi_string(KERNEL_VERSION))
    } else if sel == eval_sel {
        if args.len() < 11 * 32 {
            return Err(2);
        }
        let weights = match decode_u16_array(args, 0, MAX_PORTFOLIO_ASSETS * 2) {
            Some(v) => v,
            None => {
                return Ok(encode_risk_eval(&RiskEvaluation {
                    approved: false,
                    reason_code: risk_math::REASON_INVALID_DIMENSIONS,
                    portfolio_var_bps: 0,
                    drawdown_bps: 0,
                    slippage_bps: 0,
                    max_weight_observed_bps: 0,
                }));
            }
        };
        let cov = match decode_i64_array(args, 32, MAX_PORTFOLIO_ASSETS * MAX_PORTFOLIO_ASSETS * 2) {
            Some(v) => v,
            None => {
                return Ok(encode_risk_eval(&RiskEvaluation {
                    approved: false,
                    reason_code: risk_math::REASON_INVALID_DIMENSIONS,
                    portfolio_var_bps: 0,
                    drawdown_bps: 0,
                    slippage_bps: 0,
                    max_weight_observed_bps: 0,
                }));
            }
        };

        let current_nav = match read_u256_u128_checked(&args[64..96]) {
            Some(v) => v,
            None => return Ok(encode_risk_eval(&overflow_verdict())),
        };
        let peak_nav = match read_u256_u128_checked(&args[96..128]) {
            Some(v) => v,
            None => return Ok(encode_risk_eval(&overflow_verdict())),
        };
        let exec_price = match read_u256_u128_checked(&args[128..160]) {
            Some(v) => v,
            None => return Ok(encode_risk_eval(&overflow_verdict())),
        };
        let mark_price = match read_u256_u128_checked(&args[160..192]) {
            Some(v) => v,
            None => return Ok(encode_risk_eval(&overflow_verdict())),
        };
        let twap_price = match read_u256_u128_checked(&args[192..224]) {
            Some(v) => v,
            None => return Ok(encode_risk_eval(&overflow_verdict())),
        };

        let max_var = read_u256_u16(&args[224..256]).ok_or(3u8)?;
        let max_dd = read_u256_u16(&args[256..288]).ok_or(4u8)?;
        let max_slip = read_u256_u16(&args[288..320]).ok_or(5u8)?;
        let max_weight = read_u256_u16(&args[320..352]).ok_or(6u8)?;

        let eval = evaluate_portfolio_risk(
            &weights,
            &cov,
            current_nav,
            peak_nav,
            exec_price,
            mark_price,
            twap_price,
            max_var,
            max_dd,
            max_slip,
            max_weight,
        );
        Ok(encode_risk_eval(&eval))
    } else if sel == merkle_sel {
        if args.len() < 96 {
            return Err(7);
        }
        let mut root = [0u8; 32];
        root.copy_from_slice(&args[0..32]);
        let mut leaf = [0u8; 32];
        leaf.copy_from_slice(&args[32..64]);
        let proof = decode_bytes32_array(args, 64, 64).ok_or(8u8)?;
        let ok = verify_merkle_proof(&root, &leaf, &proof);
        Ok(encode_abi_bool(ok))
    } else if sel == ed25519_sel {
        if args.len() < 96 {
            return Err(9);
        }
        let mut digest = [0u8; 32];
        digest.copy_from_slice(&args[0..32]);
        let sig_slice = decode_abi_bytes(args, 32).ok_or(10u8)?;
        let mut pubkey = [0u8; 32];
        pubkey.copy_from_slice(&args[64..96]);
        if sig_slice.len() != 64 {
            return Ok(encode_verify_ed25519(false, &[0u8; 20]));
        }
        let mut sig = [0u8; 64];
        sig.copy_from_slice(sig_slice);
        if !ed25519_verify(&pubkey, &digest, &sig) {
            return Ok(encode_verify_ed25519(false, &[0u8; 20]));
        }
        let signer = derive_enclave_signer(&pubkey);
        Ok(encode_verify_ed25519(true, &signer))
    } else {
        Err(0xff)
    }
}

fn overflow_verdict() -> RiskEvaluation {
    RiskEvaluation {
        approved: false,
        reason_code: REASON_NUMERIC_OVERFLOW,
        portfolio_var_bps: 0,
        drawdown_bps: 0,
        slippage_bps: 0,
        max_weight_observed_bps: 0,
    }
}

/// Helper to ABI-encode `evaluatePortfolioRisk(...)` calldata for Rust tests and CLI.
#[allow(clippy::too_many_arguments)]
pub fn encode_evaluate_portfolio_risk_call(
    weights_bps: &[u16],
    cov_matrix_bps2: &[i64],
    current_nav_usdg: u128,
    peak_nav_usdg: u128,
    execution_price_e8: u128,
    oracle_mark_price_e8: u128,
    oracle_twap_price_e8: u128,
    max_var_bps: u16,
    max_drawdown_bps: u16,
    max_slippage_bps: u16,
    max_asset_weight_bps: u16,
) -> Vec<u8> {
    let sel = selector(
        "evaluatePortfolioRisk(uint16[],int64[],uint256,uint256,uint256,uint256,uint256,uint16,uint16,uint16,uint16)",
    );
    let head_bytes = 11 * 32;
    let weights_offset = head_bytes;
    let cov_offset = weights_offset + 32 + weights_bps.len() * 32;

    let mut out = Vec::with_capacity(4 + cov_offset + 32 + cov_matrix_bps2.len() * 32);
    out.extend_from_slice(&sel);
    out.extend_from_slice(&pad_u64(weights_offset as u64));
    out.extend_from_slice(&pad_u64(cov_offset as u64));
    out.extend_from_slice(&pad_u128(current_nav_usdg));
    out.extend_from_slice(&pad_u128(peak_nav_usdg));
    out.extend_from_slice(&pad_u128(execution_price_e8));
    out.extend_from_slice(&pad_u128(oracle_mark_price_e8));
    out.extend_from_slice(&pad_u128(oracle_twap_price_e8));
    out.extend_from_slice(&pad_u64(max_var_bps as u64));
    out.extend_from_slice(&pad_u64(max_drawdown_bps as u64));
    out.extend_from_slice(&pad_u64(max_slippage_bps as u64));
    out.extend_from_slice(&pad_u64(max_asset_weight_bps as u64));

    out.extend_from_slice(&pad_u64(weights_bps.len() as u64));
    for &w in weights_bps {
        out.extend_from_slice(&pad_u64(w as u64));
    }
    out.extend_from_slice(&pad_u64(cov_matrix_bps2.len() as u64));
    for &c in cov_matrix_bps2 {
        out.extend_from_slice(&pad_i64(c));
    }
    out
}

/// Arbitrum Stylus WASM `user_entrypoint` binding (`wasm32-unknown-unknown` target).
#[cfg(all(target_arch = "wasm32", feature = "stylus-wasm"))]
mod wasm_hostio {
    use super::dispatch_evm_calldata;

    #[link(wasm_import_module = "vm_hooks")]
    extern "C" {
        fn read_args(dest: *mut u8);
        fn write_result(data: *const u8, len: usize);
        fn pay_for_memory_grow(pages: u16);
    }

    #[no_mangle]
    pub extern "C" fn mark_used() {
        unsafe { pay_for_memory_grow(0) };
    }

    #[no_mangle]
    pub extern "C" fn user_entrypoint(args_len: usize) -> usize {
        let mut input = vec![0u8; args_len];
        unsafe { read_args(input.as_mut_ptr()) };
        match dispatch_evm_calldata(&input) {
            Ok(output) => {
                unsafe { write_result(output.as_ptr(), output.len()) };
                0
            }
            Err(_) => 1,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ed25519::{ed25519_public_key, ed25519_sign};
    use crate::risk_math::*;

    fn sample_4asset_cov() -> Vec<i64> {
        // [USDG (0 vol), tTSLA (350 bps daily), tAMZN (220 bps), tPLTR (400 bps)]
        // Diagonal: 0, 122500, 48400, 160000; moderate positive equity corr (~0.4)
        vec![
            0, 0, 0, 0,
            0, 122_500, 30_800, 56_000,
            0, 30_800, 48_400, 35_200,
            0, 56_000, 35_200, 160_000,
        ]
    }

    #[test]
    fn test_kernel_version_abi() {
        let sel = selector("kernelVersion()");
        let res = dispatch_evm_calldata(&sel).expect("kernelVersion call");
        assert!(res.len() >= 96);
        let len = u64::from_be_bytes(res[56..64].try_into().unwrap()) as usize;
        let s = std::str::from_utf8(&res[64..64 + len]).unwrap();
        assert_eq!(s, KERNEL_VERSION);
    }

    #[test]
    fn test_balanced_usdg_rwa_portfolio_approved() {
        // 40% USDG, 20% tTSLA, 25% tAMZN, 15% tPLTR
        let weights = [4000u16, 2000, 2500, 1500];
        let cov = sample_4asset_cov();
        let ev = evaluate_portfolio_risk(
            &weights,
            &cov,
            100_000_000_000, // 100,000 USDG
            101_000_000_000, // 0.99% drawdown (99 bps)
            24_850_000_000,  // $248.50 exec
            24_800_000_000,  // $248.00 mark (~20 bps slip)
            24_820_000_000,  // $248.20 TWAP (~8 bps dev)
            500,             // max 5.00% 1d 99% VaR
            300,             // max 3.00% drawdown
            50,              // max 50 bps slippage/TWAP dev
            3500,            // max 35% single equity weight
        );
        assert!(ev.approved, "expected approval, got {:?}", ev);
        assert_eq!(ev.reason_code, REASON_OK);
        assert_eq!(ev.drawdown_bps, 99);
        assert_eq!(ev.slippage_bps, 20);
        assert_eq!(ev.max_weight_observed_bps, 2500);
        assert!(ev.portfolio_var_bps > 200 && ev.portfolio_var_bps < 500);
    }

    #[test]
    fn test_var_breach_rejected_deterministically() {
        // 0% USDG, 50% tTSLA, 0% tAMZN, 50% tPLTR -> high volatility & VaR
        let weights = [0u16, 5000, 0, 5000];
        let cov = sample_4asset_cov();
        let ev = evaluate_portfolio_risk(
            &weights,
            &cov,
            100_000_000_000,
            100_000_000_000,
            24_800_000_000,
            24_800_000_000,
            24_800_000_000,
            500,
            300,
            50,
            6000,
        );
        assert!(!ev.approved);
        assert_eq!(ev.reason_code, REASON_VAR_EXCEEDED);
        assert!(ev.portfolio_var_bps > 500);
    }

    #[test]
    fn test_flash_loan_twap_manipulation_rejected() {
        let weights = [5000u16, 2000, 2000, 1000];
        let cov = sample_4asset_cov();
        // Mark spiked +12% above TWAP by flash-loan manipulation
        let ev = evaluate_portfolio_risk(
            &weights,
            &cov,
            100_000_000_000,
            100_000_000_000,
            27_776_000_000,
            27_776_000_000,
            24_800_000_000,
            600,
            300,
            50,
            3500,
        );
        assert!(!ev.approved);
        assert_eq!(ev.reason_code, REASON_ORACLE_TWAP_DEVIATION);
        assert_eq!(ev.slippage_bps, 1200);
    }

    #[test]
    fn test_drawdown_circuit_breaker_rejected() {
        let weights = [5000u16, 2000, 2000, 1000];
        let cov = sample_4asset_cov();
        // NAV dropped from 100k -> 94k (600 bps drawdown > 300 bps cap)
        let ev = evaluate_portfolio_risk(
            &weights,
            &cov,
            94_000_000_000,
            100_000_000_000,
            24_800_000_000,
            24_800_000_000,
            24_800_000_000,
            600,
            300,
            50,
            3500,
        );
        assert!(!ev.approved);
        assert_eq!(ev.reason_code, REASON_DRAWDOWN_BREACHED);
        assert_eq!(ev.drawdown_bps, 600);
    }

    #[test]
    fn test_concentration_limit_exempts_usdg_cash_reserve() {
        // 100% Paxos USDG cash reserve MUST be approved even when max_asset_weight_bps = 2500
        let weights = [10_000u16, 0, 0, 0];
        let cov = sample_4asset_cov();
        let ev = evaluate_portfolio_risk(
            &weights,
            &cov,
            100_000_000_000,
            100_000_000_000,
            100_000_000,
            100_000_000,
            100_000_000,
            500,
            300,
            50,
            2500,
        );
        assert!(ev.approved);
        assert_eq!(ev.portfolio_var_bps, 0);
        assert_eq!(ev.max_weight_observed_bps, 0);
    }

    #[test]
    fn test_negative_correlation_hedging_reduces_var() {
        // 2 risk assets with negative covariance (-40_000) hedge each other
        let weights = [2000u16, 4000, 4000];
        let pos_cov = vec![
            0, 0, 0,
            0, 90_000, 40_000,
            0, 40_000, 90_000,
        ];
        let neg_cov = vec![
            0, 0, 0,
            0, 90_000, -40_000,
            0, -40_000, 90_000,
        ];
        let ev_pos = evaluate_portfolio_risk(&weights, &pos_cov, 1000, 1000, 100, 100, 100, 2000, 500, 50, 5000);
        let ev_neg = evaluate_portfolio_risk(&weights, &neg_cov, 1000, 1000, 100, 100, 100, 2000, 500, 50, 5000);
        assert!(ev_pos.approved && ev_neg.approved);
        assert!(ev_neg.portfolio_var_bps < ev_pos.portfolio_var_bps);
    }

    #[test]
    fn test_abi_roundtrip_and_merkle_and_ed25519() {
        // 1. ABI roundtrip for evaluatePortfolioRisk
        let weights = [4000u16, 2000, 2500, 1500];
        let cov = sample_4asset_cov();
        let calldata = encode_evaluate_portfolio_risk_call(
            &weights,
            &cov,
            100_000_000_000,
            100_000_000_000,
            24_800_000_000,
            24_800_000_000,
            24_800_000_000,
            500,
            300,
            50,
            3500,
        );
        let res = dispatch_evm_calldata(&calldata).expect("ABI call");
        assert_eq!(res.len(), 192);
        assert_eq!(res[31], 1); // approved
        assert_eq!(res[63], 0); // REASON_OK

        // 2. Merkle proof verification
        let l1 = compute_policy_leaf(46630, &[0x11; 20], &[0xaa; 20], &keccak256(b"EQUITY_RWA"));
        let l2 = compute_policy_leaf(46630, &[0x22; 20], &[0xaa; 20], &keccak256(b"EQUITY_RWA"));
        let mut pair = [0u8; 64];
        if l1 <= l2 {
            pair[..32].copy_from_slice(&l1);
            pair[32..].copy_from_slice(&l2);
        } else {
            pair[..32].copy_from_slice(&l2);
            pair[32..].copy_from_slice(&l1);
        }
        let root = keccak256(&pair);
        assert!(verify_merkle_proof(&root, &l1, &[l2]));
        assert!(!verify_merkle_proof(&root, &keccak256(b"ROGUE_TOKEN"), &[l2]));

        // 3. Ed25519 Enclave ABI verification
        let seed = [0x42u8; 32];
        let pubkey = ed25519_public_key(&seed);
        let digest = keccak256(b"MandateRail-USDG-SaoPaulo-Intent");
        let sig = ed25519_sign(&seed, &digest);

        let sel = selector("verifyEnclaveEd25519(bytes32,bytes,bytes32)");
        let mut ed_call = Vec::new();
        ed_call.extend_from_slice(&sel);
        ed_call.extend_from_slice(&digest);
        ed_call.extend_from_slice(&pad_u64(96)); // offset to bytes signature
        ed_call.extend_from_slice(&pubkey);
        ed_call.extend_from_slice(&pad_u64(64));
        ed_call.extend_from_slice(&sig);

        let ed_res = dispatch_evm_calldata(&ed_call).expect("ed25519 ABI");
        assert_eq!(ed_res[31], 1);
        assert_eq!(&ed_res[44..64], &derive_enclave_signer(&pubkey));

        // Tampered signature must return valid=false
        let mut bad_call = ed_call.clone();
        let last = bad_call.len() - 1;
        bad_call[last] ^= 0x01;
        let bad_res = dispatch_evm_calldata(&bad_call).expect("bad ed25519 ABI");
        assert_eq!(bad_res[31], 0);
    }

    #[test]
    fn test_2500_deterministic_property_fuzz_invariants() {
        // Deterministic LCG PRNG for 2,500 property checks inside cargo test
        let mut state: u64 = 0x9e37_79b9_7f4a_7c15;
        let mut next_u64 = || -> u64 {
            state = state.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            state
        };

        for case in 0..2500u64 {
            // Property 1: isqrt floor exactness
            let n = ((next_u64() as u128) << 32) ^ (next_u64() as u128);
            let r = isqrt_u128(n);
            assert!(r * r <= n);
            assert!((r + 1).checked_mul(r + 1).map_or(true, |sq| sq > n));

            // Property 2: random 4-asset PSD diagonal+positive-corr matrix never panics and obeys monotonicity
            let w1 = (next_u64() % 3500) as u16;
            let w2 = (next_u64() % 3500) as u16;
            let w3 = (next_u64() % (10_000 - w1 as u64 - w2 as u64 + 1).min(3000)) as u16;
            let w0 = 10_000u16 - w1 - w2 - w3;
            let weights = [w0, w1, w2, w3];

            let v1 = ((next_u64() % 400) + 50) as i64;
            let v2 = ((next_u64() % 400) + 50) as i64;
            let v3 = ((next_u64() % 400) + 50) as i64;
            let cov = vec![
                0, 0, 0, 0,
                0, v1 * v1, (v1 * v2) / 3, (v1 * v3) / 4,
                0, (v1 * v2) / 3, v2 * v2, (v2 * v3) / 3,
                0, (v1 * v3) / 4, (v2 * v3) / 3, v3 * v3,
            ];

            let peak = 100_000_000_000u128;
            let drop_bps = next_u64() % 800;
            let cur = peak * (10_000 - drop_bps as u128) / 10_000;
            let mark = 20_000_000_000u128;
            let slip_sign = if case % 2 == 0 { 1i128 } else { -1i128 };
            let slip = (next_u64() % 120) as i128;
            let exec = ((mark as i128) * (10_000 + slip_sign * slip) / 10_000) as u128;

            let ev = evaluate_portfolio_risk(&weights, &cov, cur, peak, exec, mark, mark, 550, 400, 60, 3500);
            if ev.approved {
                assert!(ev.drawdown_bps <= 400);
                assert!(ev.slippage_bps <= 60);
                assert!(ev.max_weight_observed_bps <= 3500);
                assert!(ev.portfolio_var_bps <= 550);
                assert_eq!(ev.reason_code, REASON_OK);
            } else {
                assert_ne!(ev.reason_code, REASON_OK);
            }
        }
    }
}
