export const ABIS = {
  "MandateRailVault": [
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "owner_",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "usdg_",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "oracle_",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "riskKernel_",
          "type": "address"
        },
        {
          "internalType": "uint16",
          "name": "globalMaxDrawdownBps_",
          "type": "uint16"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "constructor"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        }
      ],
      "name": "AssetAlreadyTracked",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        }
      ],
      "name": "AssetNotTracked",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "caller",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "expectedAgent",
          "type": "address"
        }
      ],
      "name": "CallerNotMandateAgent",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint32",
          "name": "drawdownBps",
          "type": "uint32"
        },
        {
          "internalType": "uint16",
          "name": "maxDrawdownBps",
          "type": "uint16"
        }
      ],
      "name": "CircuitBreakerTripped",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "projected",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "cap",
          "type": "uint256"
        }
      ],
      "name": "EpochSpendCapExceeded",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "requested",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "available",
          "type": "uint256"
        }
      ],
      "name": "InsufficientAssetBalance",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "requested",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "available",
          "type": "uint256"
        }
      ],
      "name": "InsufficientUsdgBalance",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "intentNonce",
          "type": "bytes32"
        }
      ],
      "name": "IntentNonceAlreadyUsed",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "InvalidAmount",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "expected",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "actual",
          "type": "uint256"
        }
      ],
      "name": "InvalidCovarianceDimensions",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "derivedSigner",
          "type": "address"
        }
      ],
      "name": "InvalidEnclaveSignature",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "InvalidEpochDuration",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "recovered",
          "type": "address"
        }
      ],
      "name": "InvalidMandateSignature",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint64",
          "name": "validAfter",
          "type": "uint64"
        },
        {
          "internalType": "uint64",
          "name": "deadline",
          "type": "uint64"
        }
      ],
      "name": "InvalidMandateWindow",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        }
      ],
      "name": "InvalidOraclePrice",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "InvalidZeroAddress",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint64",
          "name": "deadline",
          "type": "uint64"
        },
        {
          "internalType": "uint64",
          "name": "nowTs",
          "type": "uint64"
        }
      ],
      "name": "MandateExpired",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint64",
          "name": "validAfter",
          "type": "uint64"
        },
        {
          "internalType": "uint64",
          "name": "nowTs",
          "type": "uint64"
        }
      ],
      "name": "MandateNotYetValid",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "mandateId",
          "type": "bytes32"
        }
      ],
      "name": "MandateRevoked",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "MaxTrackedAssetsReached",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "venue",
          "type": "address"
        }
      ],
      "name": "PolicyMerkleProofRejected",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "ReentrancyDetected",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint8",
          "name": "reasonCode",
          "type": "uint8"
        },
        {
          "internalType": "uint32",
          "name": "portfolioVarBps",
          "type": "uint32"
        },
        {
          "internalType": "uint32",
          "name": "drawdownBps",
          "type": "uint32"
        },
        {
          "internalType": "uint32",
          "name": "slippageBps",
          "type": "uint32"
        },
        {
          "internalType": "uint32",
          "name": "maxWeightObservedBps",
          "type": "uint32"
        }
      ],
      "name": "RiskKernelRejected",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "token",
          "type": "address"
        }
      ],
      "name": "SafeApproveFailed",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "token",
          "type": "address"
        }
      ],
      "name": "SafeTransferFailed",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "token",
          "type": "address"
        }
      ],
      "name": "SafeTransferFromFailed",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "actualOut",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "minOut",
          "type": "uint256"
        }
      ],
      "name": "SettlementOutputBelowMin",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "requested",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "cap",
          "type": "uint256"
        }
      ],
      "name": "SingleTradeCapExceeded",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "internalType": "uint64",
          "name": "updatedAt",
          "type": "uint64"
        },
        {
          "internalType": "uint64",
          "name": "nowTs",
          "type": "uint64"
        },
        {
          "internalType": "uint64",
          "name": "maxAge",
          "type": "uint64"
        }
      ],
      "name": "StaleOracleFeed",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "caller",
          "type": "address"
        }
      ],
      "name": "UnauthorizedCaller",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "VaultPaused",
      "type": "error"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": false,
          "internalType": "bool",
          "name": "tripped",
          "type": "bool"
        },
        {
          "indexed": false,
          "internalType": "uint32",
          "name": "drawdownBps",
          "type": "uint32"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "currentNavUsdg",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "peakNavUsdg",
          "type": "uint256"
        }
      ],
      "name": "CircuitBreakerStatusChanged",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "dimension",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "entries",
          "type": "uint256"
        }
      ],
      "name": "CovarianceMatrixUpdated",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "signer",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "bool",
          "name": "approved",
          "type": "bool"
        }
      ],
      "name": "EnclaveSignerUpdated",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "mandateId",
          "type": "bytes32"
        },
        {
          "indexed": false,
          "internalType": "bool",
          "name": "revoked",
          "type": "bool"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "actor",
          "type": "address"
        }
      ],
      "name": "MandateRevocationChanged",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "oldRouter",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "newRouter",
          "type": "address"
        }
      ],
      "name": "PolicyRouterUpdated",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "mandateId",
          "type": "bytes32"
        },
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "intentNonce",
          "type": "bytes32"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "targetAsset",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "address",
          "name": "venue",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "bool",
          "name": "isBuy",
          "type": "bool"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "notionalUsdg",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "assetAmount",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "effectivePriceE8",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint32",
          "name": "portfolioVarBps",
          "type": "uint32"
        },
        {
          "indexed": false,
          "internalType": "uint32",
          "name": "drawdownBps",
          "type": "uint32"
        },
        {
          "indexed": false,
          "internalType": "uint32",
          "name": "slippageBps",
          "type": "uint32"
        }
      ],
      "name": "RebalanceExecuted",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "oldKernel",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "newKernel",
          "type": "address"
        }
      ],
      "name": "RiskKernelUpdated",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "index",
          "type": "uint256"
        }
      ],
      "name": "TrackedAssetRegistered",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "depositor",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "amountUsdg",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "newPeakNavUsdg",
          "type": "uint256"
        }
      ],
      "name": "UsdgDeposited",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "mandateId",
          "type": "bytes32"
        },
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "intentNonce",
          "type": "bytes32"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "recipient",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "amountUsdg",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "epochSpendAfter",
          "type": "uint256"
        }
      ],
      "name": "UsdgSettlementExecuted",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "owner",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "recipient",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "amountUsdg",
          "type": "uint256"
        }
      ],
      "name": "UsdgWithdrawn",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": false,
          "internalType": "bool",
          "name": "paused",
          "type": "bool"
        }
      ],
      "name": "VaultPauseChanged",
      "type": "event"
    },
    {
      "inputs": [],
      "name": "ARBITRUM_ONE_CHAIN_ID",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "ARBITRUM_ONE_USDG",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "ARBITRUM_SEPOLIA_CHAIN_ID",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "ARBITRUM_SEPOLIA_USDG",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "BPS_DENOM",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "EIP712_DOMAIN_TYPEHASH",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "MANDATE_TYPEHASH",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "MAX_TRACKED_EQUITIES",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "ROBINHOOD_MAINNET_CHAIN_ID",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "ROBINHOOD_TESTNET_CHAIN_ID",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "ROBINHOOD_USDG",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "name": "approvedEnclaveSigners",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "checkAndTripDrawdownBreaker",
      "outputs": [
        {
          "internalType": "bool",
          "name": "tripped",
          "type": "bool"
        },
        {
          "internalType": "uint32",
          "name": "drawdownBps",
          "type": "uint32"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "circuitBreakerTripped",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "components": [
            {
              "internalType": "bytes32",
              "name": "mandateId",
              "type": "bytes32"
            },
            {
              "internalType": "address",
              "name": "agent",
              "type": "address"
            },
            {
              "internalType": "uint256",
              "name": "maxSingleTradeUsdg",
              "type": "uint256"
            },
            {
              "internalType": "uint256",
              "name": "maxEpochSpendUsdg",
              "type": "uint256"
            },
            {
              "internalType": "uint64",
              "name": "epochDurationSeconds",
              "type": "uint64"
            },
            {
              "internalType": "uint64",
              "name": "validAfter",
              "type": "uint64"
            },
            {
              "internalType": "uint64",
              "name": "deadline",
              "type": "uint64"
            },
            {
              "internalType": "uint16",
              "name": "maxVarBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxDrawdownBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxSlippageBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxAssetWeightBps",
              "type": "uint16"
            },
            {
              "internalType": "bytes32",
              "name": "policyMerkleRoot",
              "type": "bytes32"
            },
            {
              "internalType": "bool",
              "name": "requireEnclaveCosign",
              "type": "bool"
            }
          ],
          "internalType": "struct MandateRailVault.TreasuryMandate",
          "name": "m",
          "type": "tuple"
        }
      ],
      "name": "computeMandateDigest",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "chainId_",
          "type": "uint256"
        },
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "venue",
          "type": "address"
        },
        {
          "internalType": "bytes32",
          "name": "assetClassTag",
          "type": "bytes32"
        }
      ],
      "name": "computePolicyLeaf",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "pure",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "computePortfolioNavUsdg",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "totalNavUsdg",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "amountUsdg",
          "type": "uint256"
        }
      ],
      "name": "depositUsdg",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "domainSeparator",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "components": [
            {
              "internalType": "bytes32",
              "name": "mandateId",
              "type": "bytes32"
            },
            {
              "internalType": "address",
              "name": "agent",
              "type": "address"
            },
            {
              "internalType": "uint256",
              "name": "maxSingleTradeUsdg",
              "type": "uint256"
            },
            {
              "internalType": "uint256",
              "name": "maxEpochSpendUsdg",
              "type": "uint256"
            },
            {
              "internalType": "uint64",
              "name": "epochDurationSeconds",
              "type": "uint64"
            },
            {
              "internalType": "uint64",
              "name": "validAfter",
              "type": "uint64"
            },
            {
              "internalType": "uint64",
              "name": "deadline",
              "type": "uint64"
            },
            {
              "internalType": "uint16",
              "name": "maxVarBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxDrawdownBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxSlippageBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxAssetWeightBps",
              "type": "uint16"
            },
            {
              "internalType": "bytes32",
              "name": "policyMerkleRoot",
              "type": "bytes32"
            },
            {
              "internalType": "bool",
              "name": "requireEnclaveCosign",
              "type": "bool"
            }
          ],
          "internalType": "struct MandateRailVault.TreasuryMandate",
          "name": "mandate",
          "type": "tuple"
        },
        {
          "internalType": "bytes",
          "name": "ownerSignature",
          "type": "bytes"
        },
        {
          "components": [
            {
              "internalType": "bytes32",
              "name": "intentNonce",
              "type": "bytes32"
            },
            {
              "internalType": "address",
              "name": "targetAsset",
              "type": "address"
            },
            {
              "internalType": "address",
              "name": "venue",
              "type": "address"
            },
            {
              "internalType": "bytes32",
              "name": "assetClassTag",
              "type": "bytes32"
            },
            {
              "internalType": "bool",
              "name": "isBuy",
              "type": "bool"
            },
            {
              "internalType": "uint256",
              "name": "amountIn",
              "type": "uint256"
            },
            {
              "internalType": "uint256",
              "name": "minAmountOut",
              "type": "uint256"
            },
            {
              "internalType": "bytes32[]",
              "name": "merkleProof",
              "type": "bytes32[]"
            },
            {
              "internalType": "bytes",
              "name": "enclaveSignature",
              "type": "bytes"
            },
            {
              "internalType": "bytes32",
              "name": "enclavePubkey",
              "type": "bytes32"
            }
          ],
          "internalType": "struct MandateRailVault.RebalanceIntent",
          "name": "intent",
          "type": "tuple"
        }
      ],
      "name": "dryRunRebalance",
      "outputs": [
        {
          "components": [
            {
              "internalType": "bool",
              "name": "allowed",
              "type": "bool"
            },
            {
              "internalType": "uint8",
              "name": "reasonCode",
              "type": "uint8"
            },
            {
              "internalType": "uint32",
              "name": "portfolioVarBps",
              "type": "uint32"
            },
            {
              "internalType": "uint32",
              "name": "drawdownBps",
              "type": "uint32"
            },
            {
              "internalType": "uint32",
              "name": "slippageBps",
              "type": "uint32"
            },
            {
              "internalType": "uint32",
              "name": "maxWeightObservedBps",
              "type": "uint32"
            },
            {
              "internalType": "uint256",
              "name": "projectedNavUsdg",
              "type": "uint256"
            },
            {
              "internalType": "uint256",
              "name": "quotedOut",
              "type": "uint256"
            },
            {
              "internalType": "uint256",
              "name": "effectivePriceE8",
              "type": "uint256"
            }
          ],
          "internalType": "struct MandateRailVault.DryRunResult",
          "name": "res",
          "type": "tuple"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "components": [
            {
              "internalType": "bytes32",
              "name": "mandateId",
              "type": "bytes32"
            },
            {
              "internalType": "address",
              "name": "agent",
              "type": "address"
            },
            {
              "internalType": "uint256",
              "name": "maxSingleTradeUsdg",
              "type": "uint256"
            },
            {
              "internalType": "uint256",
              "name": "maxEpochSpendUsdg",
              "type": "uint256"
            },
            {
              "internalType": "uint64",
              "name": "epochDurationSeconds",
              "type": "uint64"
            },
            {
              "internalType": "uint64",
              "name": "validAfter",
              "type": "uint64"
            },
            {
              "internalType": "uint64",
              "name": "deadline",
              "type": "uint64"
            },
            {
              "internalType": "uint16",
              "name": "maxVarBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxDrawdownBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxSlippageBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxAssetWeightBps",
              "type": "uint16"
            },
            {
              "internalType": "bytes32",
              "name": "policyMerkleRoot",
              "type": "bytes32"
            },
            {
              "internalType": "bool",
              "name": "requireEnclaveCosign",
              "type": "bool"
            }
          ],
          "internalType": "struct MandateRailVault.TreasuryMandate",
          "name": "mandate",
          "type": "tuple"
        },
        {
          "internalType": "bytes",
          "name": "ownerSignature",
          "type": "bytes"
        },
        {
          "components": [
            {
              "internalType": "bytes32",
              "name": "intentNonce",
              "type": "bytes32"
            },
            {
              "internalType": "address",
              "name": "targetAsset",
              "type": "address"
            },
            {
              "internalType": "address",
              "name": "venue",
              "type": "address"
            },
            {
              "internalType": "bytes32",
              "name": "assetClassTag",
              "type": "bytes32"
            },
            {
              "internalType": "bool",
              "name": "isBuy",
              "type": "bool"
            },
            {
              "internalType": "uint256",
              "name": "amountIn",
              "type": "uint256"
            },
            {
              "internalType": "uint256",
              "name": "minAmountOut",
              "type": "uint256"
            },
            {
              "internalType": "bytes32[]",
              "name": "merkleProof",
              "type": "bytes32[]"
            },
            {
              "internalType": "bytes",
              "name": "enclaveSignature",
              "type": "bytes"
            },
            {
              "internalType": "bytes32",
              "name": "enclavePubkey",
              "type": "bytes32"
            }
          ],
          "internalType": "struct MandateRailVault.RebalanceIntent",
          "name": "intent",
          "type": "tuple"
        }
      ],
      "name": "executeRebalance",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "amountOut",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "effectivePriceE8",
          "type": "uint256"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "components": [
            {
              "internalType": "bytes32",
              "name": "mandateId",
              "type": "bytes32"
            },
            {
              "internalType": "address",
              "name": "agent",
              "type": "address"
            },
            {
              "internalType": "uint256",
              "name": "maxSingleTradeUsdg",
              "type": "uint256"
            },
            {
              "internalType": "uint256",
              "name": "maxEpochSpendUsdg",
              "type": "uint256"
            },
            {
              "internalType": "uint64",
              "name": "epochDurationSeconds",
              "type": "uint64"
            },
            {
              "internalType": "uint64",
              "name": "validAfter",
              "type": "uint64"
            },
            {
              "internalType": "uint64",
              "name": "deadline",
              "type": "uint64"
            },
            {
              "internalType": "uint16",
              "name": "maxVarBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxDrawdownBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxSlippageBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxAssetWeightBps",
              "type": "uint16"
            },
            {
              "internalType": "bytes32",
              "name": "policyMerkleRoot",
              "type": "bytes32"
            },
            {
              "internalType": "bool",
              "name": "requireEnclaveCosign",
              "type": "bool"
            }
          ],
          "internalType": "struct MandateRailVault.TreasuryMandate",
          "name": "mandate",
          "type": "tuple"
        },
        {
          "internalType": "bytes",
          "name": "ownerSignature",
          "type": "bytes"
        },
        {
          "components": [
            {
              "internalType": "bytes32",
              "name": "intentNonce",
              "type": "bytes32"
            },
            {
              "internalType": "address",
              "name": "recipient",
              "type": "address"
            },
            {
              "internalType": "address",
              "name": "venueTag",
              "type": "address"
            },
            {
              "internalType": "bytes32",
              "name": "assetClassTag",
              "type": "bytes32"
            },
            {
              "internalType": "uint256",
              "name": "amountUsdg",
              "type": "uint256"
            },
            {
              "internalType": "bytes32[]",
              "name": "merkleProof",
              "type": "bytes32[]"
            },
            {
              "internalType": "bytes",
              "name": "enclaveSignature",
              "type": "bytes"
            },
            {
              "internalType": "bytes32",
              "name": "enclavePubkey",
              "type": "bytes32"
            }
          ],
          "internalType": "struct MandateRailVault.UsdgSettlementIntent",
          "name": "intent",
          "type": "tuple"
        }
      ],
      "name": "executeUsdgSettlement",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "getCovarianceMatrix",
      "outputs": [
        {
          "internalType": "int64[]",
          "name": "",
          "type": "int64[]"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "getTrackedAssets",
      "outputs": [
        {
          "internalType": "address[]",
          "name": "",
          "type": "address[]"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "globalMaxDrawdownBps",
      "outputs": [
        {
          "internalType": "uint16",
          "name": "",
          "type": "uint16"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "guardian",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "components": [
            {
              "internalType": "bytes32",
              "name": "mandateId",
              "type": "bytes32"
            },
            {
              "internalType": "address",
              "name": "agent",
              "type": "address"
            },
            {
              "internalType": "uint256",
              "name": "maxSingleTradeUsdg",
              "type": "uint256"
            },
            {
              "internalType": "uint256",
              "name": "maxEpochSpendUsdg",
              "type": "uint256"
            },
            {
              "internalType": "uint64",
              "name": "epochDurationSeconds",
              "type": "uint64"
            },
            {
              "internalType": "uint64",
              "name": "validAfter",
              "type": "uint64"
            },
            {
              "internalType": "uint64",
              "name": "deadline",
              "type": "uint64"
            },
            {
              "internalType": "uint16",
              "name": "maxVarBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxDrawdownBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxSlippageBps",
              "type": "uint16"
            },
            {
              "internalType": "uint16",
              "name": "maxAssetWeightBps",
              "type": "uint16"
            },
            {
              "internalType": "bytes32",
              "name": "policyMerkleRoot",
              "type": "bytes32"
            },
            {
              "internalType": "bool",
              "name": "requireEnclaveCosign",
              "type": "bool"
            }
          ],
          "internalType": "struct MandateRailVault.TreasuryMandate",
          "name": "m",
          "type": "tuple"
        }
      ],
      "name": "hashMandate",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "pure",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        },
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "name": "mandateEpochSpend",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "maxOracleAgeSeconds",
      "outputs": [
        {
          "internalType": "uint64",
          "name": "",
          "type": "uint64"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "oracle",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "owner",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "paused",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "peakNavUsdg",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "policyRouter",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        }
      ],
      "name": "registerTrackedAsset",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bool",
          "name": "reanchorPeakNav",
          "type": "bool"
        }
      ],
      "name": "resetCircuitBreaker",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "mandateId",
          "type": "bytes32"
        },
        {
          "internalType": "bool",
          "name": "revoked",
          "type": "bool"
        }
      ],
      "name": "revokeMandate",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "mandateId",
          "type": "bytes32"
        }
      ],
      "name": "revokeMandateFromRouter",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "name": "revokedMandates",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "riskKernel",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "signer",
          "type": "address"
        },
        {
          "internalType": "bool",
          "name": "approved",
          "type": "bool"
        }
      ],
      "name": "setApprovedEnclaveSigner",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "int64[]",
          "name": "covMatrixBps2",
          "type": "int64[]"
        }
      ],
      "name": "setCovarianceMatrix",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "newGuardian",
          "type": "address"
        }
      ],
      "name": "setGuardian",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint64",
          "name": "newMaxAgeSeconds",
          "type": "uint64"
        }
      ],
      "name": "setMaxOracleAge",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bool",
          "name": "paused_",
          "type": "bool"
        }
      ],
      "name": "setPaused",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "newRouter",
          "type": "address"
        }
      ],
      "name": "setPolicyRouter",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "newKernel",
          "type": "address"
        }
      ],
      "name": "setRiskKernel",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "totalExecutions",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "totalVolumeUsdg",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "name": "trackedAssetIndexPlusOne",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "name": "trackedAssets",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "usdg",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "name": "usedIntentNonces",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "recipient",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "amountUsdg",
          "type": "uint256"
        }
      ],
      "name": "withdrawUsdg",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    }
  ],
  "CrossChainPolicyRouter": [
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "owner_",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "usdg_",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "vault_",
          "type": "address"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "constructor"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "projected",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "cap",
          "type": "uint256"
        }
      ],
      "name": "CrossChainEpochCapExceeded",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "recovered",
          "type": "address"
        }
      ],
      "name": "InvalidOwnerSignature",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "chainId",
          "type": "uint256"
        },
        {
          "internalType": "address",
          "name": "actual",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "expected",
          "type": "address"
        }
      ],
      "name": "InvalidPeerRouter",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "InvalidZeroAddress",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "packetHash",
          "type": "bytes32"
        }
      ],
      "name": "PacketAlreadyConsumed",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint64",
          "name": "deadline",
          "type": "uint64"
        },
        {
          "internalType": "uint64",
          "name": "nowTs",
          "type": "uint64"
        }
      ],
      "name": "PacketExpired",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "chainId",
          "type": "uint256"
        }
      ],
      "name": "PeerChainDisabled",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "ReentrancyDetected",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "token",
          "type": "address"
        }
      ],
      "name": "SafeTransferFromFailed",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "caller",
          "type": "address"
        }
      ],
      "name": "UnauthorizedCaller",
      "type": "error"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "packetHash",
          "type": "bytes32"
        },
        {
          "indexed": true,
          "internalType": "uint256",
          "name": "srcChainId",
          "type": "uint256"
        },
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "mandateId",
          "type": "bytes32"
        }
      ],
      "name": "CrossChainRevocationApplied",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "packetId",
          "type": "bytes32"
        },
        {
          "indexed": true,
          "internalType": "uint256",
          "name": "dstChainId",
          "type": "uint256"
        },
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "mandateId",
          "type": "bytes32"
        },
        {
          "indexed": false,
          "internalType": "string",
          "name": "reason",
          "type": "string"
        }
      ],
      "name": "CrossChainRevocationBroadcast",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "packetId",
          "type": "bytes32"
        },
        {
          "indexed": true,
          "internalType": "uint256",
          "name": "dstChainId",
          "type": "uint256"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "recipient",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "amountUsdg",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "outboundNonce",
          "type": "uint256"
        }
      ],
      "name": "CrossChainUsdgDispatched",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "uint256",
          "name": "remoteChainId",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "address",
          "name": "remoteRouter",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "maxEpochBridgeUsdg",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "bool",
          "name": "enabled",
          "type": "bool"
        }
      ],
      "name": "PeerChainConfigured",
      "type": "event"
    },
    {
      "inputs": [],
      "name": "ARBITRUM_ONE_USDG_OFT",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "CROSS_CHAIN_REVOKE_TYPEHASH",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "EIP712_DOMAIN_TYPEHASH",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "ROBINHOOD_MAINNET_USDG_OFT",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "dstChainId",
          "type": "uint256"
        },
        {
          "internalType": "bytes32",
          "name": "mandateId",
          "type": "bytes32"
        },
        {
          "internalType": "string",
          "name": "reason",
          "type": "string"
        }
      ],
      "name": "broadcastGlobalRevocation",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "packetId",
          "type": "bytes32"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "name": "chainEpochBridgedUsdg",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "srcChainId",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "dstChainId",
          "type": "uint256"
        },
        {
          "internalType": "bytes32",
          "name": "mandateId",
          "type": "bytes32"
        },
        {
          "internalType": "bytes32",
          "name": "packetNonce",
          "type": "bytes32"
        },
        {
          "internalType": "uint64",
          "name": "deadline",
          "type": "uint64"
        }
      ],
      "name": "computeRevocationDigest",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "remoteChainId",
          "type": "uint256"
        },
        {
          "internalType": "address",
          "name": "remoteRouter",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "maxEpochBridgeUsdg",
          "type": "uint256"
        },
        {
          "internalType": "bool",
          "name": "enabled",
          "type": "bool"
        }
      ],
      "name": "configurePeerChain",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "name": "consumedPackets",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "dstChainId",
          "type": "uint256"
        },
        {
          "internalType": "address",
          "name": "recipient",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "amountUsdg",
          "type": "uint256"
        }
      ],
      "name": "dispatchCrossChainUsdg",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "packetId",
          "type": "bytes32"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "domainSeparator",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "epochDurationSeconds",
      "outputs": [
        {
          "internalType": "uint64",
          "name": "",
          "type": "uint64"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "name": "globallyRevokedMandates",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "guardian",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "outboundNonce",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "owner",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "name": "peerChains",
      "outputs": [
        {
          "internalType": "address",
          "name": "remoteRouter",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "maxEpochBridgeUsdg",
          "type": "uint256"
        },
        {
          "internalType": "bool",
          "name": "enabled",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "srcChainId",
          "type": "uint256"
        },
        {
          "internalType": "address",
          "name": "srcRouter",
          "type": "address"
        },
        {
          "internalType": "bytes32",
          "name": "mandateId",
          "type": "bytes32"
        },
        {
          "internalType": "bytes32",
          "name": "packetNonce",
          "type": "bytes32"
        },
        {
          "internalType": "uint64",
          "name": "deadline",
          "type": "uint64"
        },
        {
          "internalType": "bytes",
          "name": "ownerSignature",
          "type": "bytes"
        }
      ],
      "name": "receiveCrossChainRevocation",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "usdg",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "vault",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    }
  ],
  "OraclePriceFeed": [
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "admin_",
          "type": "address"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "constructor"
    },
    {
      "inputs": [],
      "name": "InvalidPrice",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "caller",
          "type": "address"
        }
      ],
      "name": "UnauthorizedOracleAdmin",
      "type": "error"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "markPriceE8",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "twapPriceE8",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint64",
          "name": "updatedAt",
          "type": "uint64"
        }
      ],
      "name": "PriceUpdated",
      "type": "event"
    },
    {
      "inputs": [],
      "name": "admin",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        }
      ],
      "name": "getPrice",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "markPriceE8",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "twapPriceE8",
          "type": "uint256"
        },
        {
          "internalType": "uint64",
          "name": "updatedAt",
          "type": "uint64"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "markPriceE8",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "twapPriceE8",
          "type": "uint256"
        }
      ],
      "name": "setPrice",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "markPriceE8",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "twapPriceE8",
          "type": "uint256"
        },
        {
          "internalType": "uint64",
          "name": "updatedAt",
          "type": "uint64"
        }
      ],
      "name": "setPriceWithTimestamp",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    }
  ],
  "RwaSettlementVenue": [
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "usdg_",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "oracle_",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "admin_",
          "type": "address"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "constructor"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "token",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "requested",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "available",
          "type": "uint256"
        }
      ],
      "name": "InsufficientVenueLiquidity",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "InvalidAmount",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "InvalidOraclePrice",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "token",
          "type": "address"
        }
      ],
      "name": "SafeTransferFailed",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "token",
          "type": "address"
        }
      ],
      "name": "SafeTransferFromFailed",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "actualOut",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "minOut",
          "type": "uint256"
        }
      ],
      "name": "SlippageLimitExceeded",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "caller",
          "type": "address"
        }
      ],
      "name": "UnauthorizedVenueAdmin",
      "type": "error"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "trader",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "bool",
          "name": "isBuy",
          "type": "bool"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "usdgAmount",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "assetAmount",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "effectivePriceE8",
          "type": "uint256"
        }
      ],
      "name": "RwaTradeSettled",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": false,
          "internalType": "uint16",
          "name": "newSpreadBps",
          "type": "uint16"
        }
      ],
      "name": "SpreadUpdated",
      "type": "event"
    },
    {
      "inputs": [],
      "name": "admin",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "usdgIn",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "minAssetOut",
          "type": "uint256"
        },
        {
          "internalType": "address",
          "name": "recipient",
          "type": "address"
        }
      ],
      "name": "buyAsset",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "assetOut",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "effectivePriceE8",
          "type": "uint256"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "oracle",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "usdgIn",
          "type": "uint256"
        }
      ],
      "name": "quoteBuyAsset",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "assetOut",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "effectivePriceE8",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "assetIn",
          "type": "uint256"
        }
      ],
      "name": "quoteSellAsset",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "usdgOut",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "effectivePriceE8",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "asset",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "assetIn",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "minUsdgOut",
          "type": "uint256"
        },
        {
          "internalType": "address",
          "name": "recipient",
          "type": "address"
        }
      ],
      "name": "sellAsset",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "usdgOut",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "effectivePriceE8",
          "type": "uint256"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint16",
          "name": "newSpreadBps",
          "type": "uint16"
        }
      ],
      "name": "setSpreadBps",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "spreadBps",
      "outputs": [
        {
          "internalType": "uint16",
          "name": "",
          "type": "uint16"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "usdg",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    }
  ],
  "IRiskKernel": [
    {
      "inputs": [
        {
          "internalType": "uint16[]",
          "name": "weightsBps",
          "type": "uint16[]"
        },
        {
          "internalType": "int64[]",
          "name": "covMatrixBps2",
          "type": "int64[]"
        },
        {
          "internalType": "uint256",
          "name": "currentNavUsdg",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "peakNavUsdg",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "executionPriceE8",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "oracleMarkPriceE8",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "oracleTwapPriceE8",
          "type": "uint256"
        },
        {
          "internalType": "uint16",
          "name": "maxVarBps",
          "type": "uint16"
        },
        {
          "internalType": "uint16",
          "name": "maxDrawdownBps",
          "type": "uint16"
        },
        {
          "internalType": "uint16",
          "name": "maxSlippageBps",
          "type": "uint16"
        },
        {
          "internalType": "uint16",
          "name": "maxAssetWeightBps",
          "type": "uint16"
        }
      ],
      "name": "evaluatePortfolioRisk",
      "outputs": [
        {
          "internalType": "bool",
          "name": "approved",
          "type": "bool"
        },
        {
          "internalType": "uint8",
          "name": "reasonCode",
          "type": "uint8"
        },
        {
          "internalType": "uint32",
          "name": "portfolioVarBps",
          "type": "uint32"
        },
        {
          "internalType": "uint32",
          "name": "drawdownBps",
          "type": "uint32"
        },
        {
          "internalType": "uint32",
          "name": "slippageBps",
          "type": "uint32"
        },
        {
          "internalType": "uint32",
          "name": "maxWeightObservedBps",
          "type": "uint32"
        }
      ],
      "stateMutability": "pure",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "kernelVersion",
      "outputs": [
        {
          "internalType": "string",
          "name": "",
          "type": "string"
        }
      ],
      "stateMutability": "pure",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "digest",
          "type": "bytes32"
        },
        {
          "internalType": "bytes",
          "name": "signature",
          "type": "bytes"
        },
        {
          "internalType": "bytes32",
          "name": "pubkey",
          "type": "bytes32"
        }
      ],
      "name": "verifyEnclaveEd25519",
      "outputs": [
        {
          "internalType": "bool",
          "name": "valid",
          "type": "bool"
        },
        {
          "internalType": "address",
          "name": "derivedSigner",
          "type": "address"
        }
      ],
      "stateMutability": "pure",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "root",
          "type": "bytes32"
        },
        {
          "internalType": "bytes32",
          "name": "leaf",
          "type": "bytes32"
        },
        {
          "internalType": "bytes32[]",
          "name": "proof",
          "type": "bytes32[]"
        }
      ],
      "name": "verifyPolicyMerkleProof",
      "outputs": [
        {
          "internalType": "bool",
          "name": "valid",
          "type": "bool"
        }
      ],
      "stateMutability": "pure",
      "type": "function"
    }
  ],
  "UsdgToken": [
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "minter_",
          "type": "address"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "constructor"
    },
    {
      "inputs": [],
      "name": "InsufficientAllowance",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "InsufficientBalance",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "UnauthorizedMinter",
      "type": "error"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "owner",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "spender",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "value",
          "type": "uint256"
        }
      ],
      "name": "Approval",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "from",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "to",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "value",
          "type": "uint256"
        }
      ],
      "name": "Transfer",
      "type": "event"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "name": "allowance",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "spender",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "approve",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "name": "balanceOf",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "decimals",
      "outputs": [
        {
          "internalType": "uint8",
          "name": "",
          "type": "uint8"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "to",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "mint",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "minter",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "name",
      "outputs": [
        {
          "internalType": "string",
          "name": "",
          "type": "string"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "symbol",
      "outputs": [
        {
          "internalType": "string",
          "name": "",
          "type": "string"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "totalSupply",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "to",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "transfer",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "from",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "to",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "transferFrom",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    }
  ],
  "TokenizedEquity": [
    {
      "inputs": [
        {
          "internalType": "string",
          "name": "name_",
          "type": "string"
        },
        {
          "internalType": "string",
          "name": "symbol_",
          "type": "string"
        },
        {
          "internalType": "address",
          "name": "minter_",
          "type": "address"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "constructor"
    },
    {
      "inputs": [],
      "name": "InsufficientAllowance",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "InsufficientBalance",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "UnauthorizedMinter",
      "type": "error"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "owner",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "spender",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "value",
          "type": "uint256"
        }
      ],
      "name": "Approval",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "from",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "to",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "value",
          "type": "uint256"
        }
      ],
      "name": "Transfer",
      "type": "event"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "name": "allowance",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "spender",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "approve",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "name": "balanceOf",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "decimals",
      "outputs": [
        {
          "internalType": "uint8",
          "name": "",
          "type": "uint8"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "to",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "mint",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "minter",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "name",
      "outputs": [
        {
          "internalType": "string",
          "name": "",
          "type": "string"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "symbol",
      "outputs": [
        {
          "internalType": "string",
          "name": "",
          "type": "string"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "totalSupply",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "to",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "transfer",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "from",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "to",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "transferFrom",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    }
  ]
} as const;
export const BENCHMARK_SNAPSHOT = {
  "generatedAt": "2026-12-04T18:01:25.599Z",
  "methodology": "Solidity EVM gas measured directly via @ethereumjs/evm (Cancun hardfork, solc 0.8.28 viaIR optimizer=200); Stylus Rust WASM executed directly via compiled wasm32-unknown-unknown binary under Arbitrum Nitro vm_hooks with calibrated ArbWasm ink-to-gas budget.",
  "stylusBinary": {
    "target": "wasm32-unknown-unknown",
    "rawBytes": 42261,
    "brotliBytes": 15634,
    "gzipBytes": 18264,
    "arbWasmLimitBytes": 24576,
    "withinArbWasmLimit": true
  },
  "portfolioDimensions": [
    {
      "assets": 2,
      "covarianceOps": 4,
      "solidityEvmGas": 8133,
      "stylusWasmCalibratedGas": 3707,
      "gasSaved": 4426,
      "savingsPct": 54.42
    },
    {
      "assets": 4,
      "covarianceOps": 16,
      "solidityEvmGas": 18053,
      "stylusWasmCalibratedGas": 4334,
      "gasSaved": 13719,
      "savingsPct": 75.99
    },
    {
      "assets": 6,
      "covarianceOps": 36,
      "solidityEvmGas": 33683,
      "stylusWasmCalibratedGas": 5320,
      "gasSaved": 28363,
      "savingsPct": 84.21
    },
    {
      "assets": 8,
      "covarianceOps": 64,
      "solidityEvmGas": 55021,
      "stylusWasmCalibratedGas": 6664,
      "gasSaved": 48357,
      "savingsPct": 87.89
    }
  ],
  "endToEndRebalance6Asset": {
    "solidityKernelTxGas": 164947,
    "stylusKernelTxGas": 138359,
    "gasSaved": 26588,
    "savingsPct": 16.12
  }
} as const;
