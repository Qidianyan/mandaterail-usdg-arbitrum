//! Deterministic fixed-point institutional portfolio risk math for MandateRail USDG.
//!
//! Zero floating-point operations: guarantees 1:1 bit-exact consensus parity between
//! Arbitrum Stylus Rust WASM (`stylus_risk_kernel.wasm`) and `SolidityRiskEngine.sol`.

use crate::keccak::keccak256;

pub const MAX_PORTFOLIO_ASSETS: usize = 8;
pub const BPS_DENOM: u128 = 10_000;
pub const BPS_SQ_DENOM: i128 = 100_000_000; // 10_000^2
pub const Z_SCORE_99_E3: u128 = 2_326; // Standard normal 99% one-tailed z = 2.326

// Deterministic Risk Verdict Reason Codes (exact match with IRiskKernel.sol)
pub const REASON_OK: u8 = 0;
pub const REASON_INVALID_WEIGHTS: u8 = 1;
pub const REASON_CONCENTRATION_EXCEEDED: u8 = 2;
pub const REASON_DRAWDOWN_BREACHED: u8 = 3;
pub const REASON_ORACLE_TWAP_DEVIATION: u8 = 4;
pub const REASON_SLIPPAGE_EXCEEDED: u8 = 5;
pub const REASON_ZERO_ORACLE_PRICE: u8 = 6;
pub const REASON_INVALID_COVARIANCE: u8 = 7;
pub const REASON_VAR_EXCEEDED: u8 = 8;
pub const REASON_INVALID_DIMENSIONS: u8 = 9;
pub const REASON_NUMERIC_OVERFLOW: u8 = 10;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RiskEvaluation {
    pub approved: bool,
    pub reason_code: u8,
    pub portfolio_var_bps: u32,
    pub drawdown_bps: u32,
    pub slippage_bps: u32,
    pub max_weight_observed_bps: u32,
}

/// Exact integer floor square root for u128 (matches Solidity Newton-Raphson `isqrt` bit-for-bit).
pub fn isqrt_u128(n: u128) -> u128 {
    if n <= 1 {
        return n;
    }
    let mut x0 = 1u128 << ((128 - n.leading_zeros() + 1) / 2);
    loop {
        let x1 = (x0 + n / x0) >> 1;
        if x1 >= x0 {
            return x0;
        }
        x0 = x1;
    }
}

fn clamp_u32(v: u128) -> u32 {
    if v > u32::MAX as u128 {
        u32::MAX
    } else {
        v as u32
    }
}

fn abs_diff_u128(a: u128, b: u128) -> u128 {
    if a >= b { a - b } else { b - a }
}

/// Evaluates multi-dimensional institutional treasury risk bounds in fixed-point arithmetic:
/// 1. Portfolio weight conservation (`sum(w) == 10_000`) & risk-asset concentration (`i >= 1`, index 0 = USDG reserve)
/// 2. High-Water-Mark NAV Drawdown circuit breaker
/// 3. Oracle Mark vs TWAP deviation (flash-loan manipulation guard) & Execution vs Mark slippage
/// 4. Quadratic covariance form `Q = w^T * Sigma * w`, volatility `sigma = isqrt(Q / 1e8)`,
///    and conservative 99% 1-day Parametric VaR `ceil(sigma * 2.326)`
#[allow(clippy::too_many_arguments)]
pub fn evaluate_portfolio_risk(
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
) -> RiskEvaluation {
    let n = weights_bps.len();
    if n == 0 || n > MAX_PORTFOLIO_ASSETS || cov_matrix_bps2.len() != n * n {
        return RiskEvaluation {
            approved: false,
            reason_code: REASON_INVALID_DIMENSIONS,
            portfolio_var_bps: 0,
            drawdown_bps: 0,
            slippage_bps: 0,
            max_weight_observed_bps: 0,
        };
    }

    let mut weight_sum: u32 = 0;
    let mut max_risk_weight: u32 = 0;
    for (idx, &w) in weights_bps.iter().enumerate() {
        weight_sum += w as u32;
        // Index 0 is Paxos USDG reserve cash; single-asset equity concentration applies to indices 1..N-1.
        if idx >= 1 && (w as u32) > max_risk_weight {
            max_risk_weight = w as u32;
        }
    }

    if weight_sum != 10_000 {
        return RiskEvaluation {
            approved: false,
            reason_code: REASON_INVALID_WEIGHTS,
            portfolio_var_bps: 0,
            drawdown_bps: 0,
            slippage_bps: 0,
            max_weight_observed_bps: max_risk_weight,
        };
    }

    // Drawdown relative to High-Water-Mark NAV
    let drawdown_bps: u32 = if peak_nav_usdg == 0 || current_nav_usdg >= peak_nav_usdg {
        0
    } else {
        let drop = peak_nav_usdg - current_nav_usdg;
        clamp_u32(drop.saturating_mul(BPS_DENOM) / peak_nav_usdg)
    };

    if execution_price_e8 == 0 || oracle_mark_price_e8 == 0 || oracle_twap_price_e8 == 0 {
        return RiskEvaluation {
            approved: false,
            reason_code: REASON_ZERO_ORACLE_PRICE,
            portfolio_var_bps: 0,
            drawdown_bps,
            slippage_bps: 0,
            max_weight_observed_bps: max_risk_weight,
        };
    }

    // Oracle Mark vs TWAP deviation & Execution vs Mark slippage
    let twap_dev_bps = clamp_u32(
        abs_diff_u128(oracle_mark_price_e8, oracle_twap_price_e8)
            .saturating_mul(BPS_DENOM)
            / oracle_twap_price_e8,
    );
    let exec_slip_bps = clamp_u32(
        abs_diff_u128(execution_price_e8, oracle_mark_price_e8)
            .saturating_mul(BPS_DENOM)
            / oracle_mark_price_e8,
    );
    let slippage_bps = if twap_dev_bps >= exec_slip_bps {
        twap_dev_bps
    } else {
        exec_slip_bps
    };

    // Quadratic portfolio variance: Q = sum_{i,j} w_i * w_j * Sigma_{i,j}
    let mut quad_sum: i128 = 0;
    for i in 0..n {
        let wi = weights_bps[i] as i128;
        if wi == 0 {
            continue;
        }
        let row_offset = i * n;
        for j in 0..n {
            let wj = weights_bps[j] as i128;
            if wj == 0 {
                continue;
            }
            let cov = cov_matrix_bps2[row_offset + j] as i128;
            let term = wi.saturating_mul(wj).saturating_mul(cov);
            quad_sum = quad_sum.saturating_add(term);
        }
    }

    if quad_sum < 0 {
        return RiskEvaluation {
            approved: false,
            reason_code: REASON_INVALID_COVARIANCE,
            portfolio_var_bps: 0,
            drawdown_bps,
            slippage_bps,
            max_weight_observed_bps: max_risk_weight,
        };
    }

    let variance_bps2: u128 = (quad_sum / BPS_SQ_DENOM) as u128;
    let sigma_bps: u128 = isqrt_u128(variance_bps2);
    // Conservative ceiling 99% VaR: ceil(sigma_bps * 2326 / 1000)
    let portfolio_var_bps: u32 = if sigma_bps == 0 {
        0
    } else {
        clamp_u32((sigma_bps.saturating_mul(Z_SCORE_99_E3).saturating_add(999)) / 1_000)
    };

    // Deterministic priority enforcement
    if drawdown_bps > max_drawdown_bps as u32 {
        return RiskEvaluation {
            approved: false,
            reason_code: REASON_DRAWDOWN_BREACHED,
            portfolio_var_bps,
            drawdown_bps,
            slippage_bps,
            max_weight_observed_bps: max_risk_weight,
        };
    }
    if twap_dev_bps > max_slippage_bps as u32 {
        return RiskEvaluation {
            approved: false,
            reason_code: REASON_ORACLE_TWAP_DEVIATION,
            portfolio_var_bps,
            drawdown_bps,
            slippage_bps,
            max_weight_observed_bps: max_risk_weight,
        };
    }
    if exec_slip_bps > max_slippage_bps as u32 {
        return RiskEvaluation {
            approved: false,
            reason_code: REASON_SLIPPAGE_EXCEEDED,
            portfolio_var_bps,
            drawdown_bps,
            slippage_bps,
            max_weight_observed_bps: max_risk_weight,
        };
    }
    if max_risk_weight > max_asset_weight_bps as u32 {
        return RiskEvaluation {
            approved: false,
            reason_code: REASON_CONCENTRATION_EXCEEDED,
            portfolio_var_bps,
            drawdown_bps,
            slippage_bps,
            max_weight_observed_bps: max_risk_weight,
        };
    }
    if portfolio_var_bps > max_var_bps as u32 {
        return RiskEvaluation {
            approved: false,
            reason_code: REASON_VAR_EXCEEDED,
            portfolio_var_bps,
            drawdown_bps,
            slippage_bps,
            max_weight_observed_bps: max_risk_weight,
        };
    }

    RiskEvaluation {
        approved: true,
        reason_code: REASON_OK,
        portfolio_var_bps,
        drawdown_bps,
        slippage_bps,
        max_weight_observed_bps: max_risk_weight,
    }
}

/// Verifies a sorted-pair Keccak-256 Merkle proof (OpenZeppelin / Solidity parity).
pub fn verify_merkle_proof(root: &[u8; 32], leaf: &[u8; 32], proof: &[[u8; 32]]) -> bool {
    let mut computed = *leaf;
    let mut pair = [0u8; 64];
    for sibling in proof {
        if computed <= *sibling {
            pair[..32].copy_from_slice(&computed);
            pair[32..].copy_from_slice(sibling);
        } else {
            pair[..32].copy_from_slice(sibling);
            pair[32..].copy_from_slice(&computed);
        }
        computed = keccak256(&pair);
    }
    computed == *root
}

/// Computes a canonical policy allowlist leaf matching Solidity:
/// `keccak256(abi.encode(chainId, asset, venue, assetClassTag))`
pub fn compute_policy_leaf(
    chain_id: u64,
    asset: &[u8; 20],
    venue: &[u8; 20],
    asset_class_tag: &[u8; 32],
) -> [u8; 32] {
    let mut buf = [0u8; 128];
    buf[24..32].copy_from_slice(&chain_id.to_be_bytes());
    buf[44..64].copy_from_slice(asset);
    buf[76..96].copy_from_slice(venue);
    buf[96..128].copy_from_slice(asset_class_tag);
    keccak256(&buf)
}
