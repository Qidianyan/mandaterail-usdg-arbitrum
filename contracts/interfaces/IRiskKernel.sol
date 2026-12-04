// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title IRiskKernel
/// @notice Shared ABI implemented identically by the Arbitrum Stylus Rust WASM kernel
///         (`stylus_risk_kernel.wasm`) and the pure-Solidity reference fallback (`SolidityRiskEngine.sol`).
interface IRiskKernel {
    function kernelVersion() external pure returns (string memory);

    function evaluatePortfolioRisk(
        uint16[] calldata weightsBps,
        int64[] calldata covMatrixBps2,
        uint256 currentNavUsdg,
        uint256 peakNavUsdg,
        uint256 executionPriceE8,
        uint256 oracleMarkPriceE8,
        uint256 oracleTwapPriceE8,
        uint16 maxVarBps,
        uint16 maxDrawdownBps,
        uint16 maxSlippageBps,
        uint16 maxAssetWeightBps
    )
        external
        pure
        returns (
            bool approved,
            uint8 reasonCode,
            uint32 portfolioVarBps,
            uint32 drawdownBps,
            uint32 slippageBps,
            uint32 maxWeightObservedBps
        );

    function verifyPolicyMerkleProof(
        bytes32 root,
        bytes32 leaf,
        bytes32[] calldata proof
    ) external pure returns (bool valid);

    function verifyEnclaveEd25519(
        bytes32 digest,
        bytes calldata signature,
        bytes32 pubkey
    ) external pure returns (bool valid, address derivedSigner);
}
