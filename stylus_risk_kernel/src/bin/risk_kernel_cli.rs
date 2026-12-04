//! CLI helper for local Ed25519 enclave signing and raw Stylus calldata inspection.
use mandate_rail_stylus_kernel::{
    derive_enclave_signer, dispatch_evm_calldata,
    ed25519::{ed25519_public_key, ed25519_sign},
};

fn decode_hex(s: &str) -> Result<Vec<u8>, String> {
    let clean = s.strip_prefix("0x").unwrap_or(s);
    if clean.len() % 2 != 0 {
        return Err("odd hex length".into());
    }
    let mut out = Vec::with_capacity(clean.len() / 2);
    for i in (0..clean.len()).step_by(2) {
        let byte = u8::from_str_radix(&clean[i..i + 2], 16).map_err(|e| e.to_string())?;
        out.push(byte);
    }
    Ok(out)
}

fn encode_hex(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(2 + bytes.len() * 2);
    s.push_str("0x");
    for b in bytes {
        s.push_str(&format!("{:02x}", b));
    }
    s
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 2 {
        eprintln!("Usage: risk_kernel_cli <call 0xCALLDATA | sign 0xSEED32 0xDIGEST32>");
        std::process::exit(1);
    }
    match args[1].as_str() {
        "call" => {
            if args.len() != 3 {
                eprintln!("Expected calldata hex");
                std::process::exit(1);
            }
            let input = decode_hex(&args[2]).unwrap_or_else(|e| {
                eprintln!("hex error: {}", e);
                std::process::exit(1);
            });
            match dispatch_evm_calldata(&input) {
                Ok(out) => println!("{}", encode_hex(&out)),
                Err(code) => {
                    eprintln!("dispatch error code {}", code);
                    std::process::exit(2);
                }
            }
        }
        "sign" => {
            if args.len() != 4 {
                eprintln!("Expected seed32 and digest32");
                std::process::exit(1);
            }
            let seed_vec = decode_hex(&args[2]).expect("seed hex");
            let digest_vec = decode_hex(&args[3]).expect("digest hex");
            let mut seed = [0u8; 32];
            let mut digest = [0u8; 32];
            seed.copy_from_slice(&seed_vec);
            digest.copy_from_slice(&digest_vec);
            let pubkey = ed25519_public_key(&seed);
            let sig = ed25519_sign(&seed, &digest);
            let signer = derive_enclave_signer(&pubkey);
            println!(
                "{{\"pubkey\":\"{}\",\"signature\":\"{}\",\"derivedSigner\":\"{}\"}}",
                encode_hex(&pubkey),
                encode_hex(&sig),
                encode_hex(&signer)
            );
        }
        other => {
            eprintln!("Unknown command: {}", other);
            std::process::exit(1);
        }
    }
}
