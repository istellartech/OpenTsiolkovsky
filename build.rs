use std::process::Command;

fn git(args: &[&str]) -> Option<String> {
    let result = Command::new("git").args(args).output().ok()?;
    result
        .status
        .success()
        .then(|| String::from_utf8_lossy(&result.stdout).trim().to_owned())
}

// Only measure this checkout's default target directory on local dev builds.
fn warn_large_target() {
    if !cfg!(unix) || std::env::var("PROFILE").as_deref() != Ok("debug") {
        return;
    }
    let target =
        std::path::PathBuf::from(std::env::var_os("CARGO_MANIFEST_DIR").unwrap()).join("target");
    if !std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).starts_with(&target) {
        return;
    }
    let Ok(usage) = Command::new("du").arg("-sk").arg(&target).output() else {
        return;
    };
    let output = String::from_utf8_lossy(&usage.stdout);
    if let Some(kib) = output
        .split_whitespace()
        .next()
        .and_then(|s| s.parse::<u64>().ok())
        && kib >= 3 * 1024 * 1024
    {
        println!(
            "cargo:warning=target/ uses {} MiB. Run 'cargo trim-dev --dry-run' to preview dev cleanup, then 'cargo trim-dev' to remove dev artifacts.",
            kib / 1024
        );
    }
}

fn main() {
    warn_large_target();
    println!("cargo:rerun-if-env-changed=OPENTSIOLKOVSKY_REVISION");
    for path in ["src", "Cargo.toml", "Cargo.lock", ".git/HEAD", ".git/index"] {
        println!("cargo:rerun-if-changed={path}");
    }
    let revision = std::env::var("OPENTSIOLKOVSKY_REVISION")
        .ok()
        .or_else(|| {
            let mut revision = git(&["rev-parse", "--short=12", "HEAD"])?;
            let dirty = git(&[
                "status",
                "--porcelain",
                "--untracked-files=normal",
                "--",
                "src",
                "build.rs",
                "Cargo.toml",
                "Cargo.lock",
            ]);
            if dirty.is_none_or(|s| !s.is_empty()) {
                revision.push_str("-dirty");
            }
            Some(revision)
        })
        .unwrap_or_else(|| "unrecorded".into());
    println!("cargo:rustc-env=OPENTSIOLKOVSKY_REVISION={revision}");
}
