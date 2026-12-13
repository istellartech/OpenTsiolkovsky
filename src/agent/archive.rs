//! Prepare all artifacts before replacing a previous run. The manifest is
//! published last, so an interrupted update cannot retain an old manifest.
use crate::Config;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::{
    fs, io,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

pub(super) fn save(
    dir: &Path,
    config: &Config,
    command: &str,
    elapsed: Duration,
    parameters: Value,
    write: impl FnOnce(&Path) -> io::Result<Value>,
) -> io::Result<Value> {
    fs::create_dir_all(dir)?;
    let stage = tempfile::Builder::new().prefix(".ots-").tempdir_in(dir)?;
    let root = stage.path();
    let mut files = write(root)?;
    let resolved = root.join("config.resolved.json");
    let mut snapshot = json!(config);
    snapshot["simulation"]["integrator"] = json!(
        config
            .simulation
            .integrator
            .resolved(config.simulation.output_step_s)
    );
    snapshot["wind"] = json!(config.wind);
    snapshot["atmosphere"] = json!(config.atmosphere);
    let bytes = serde_json::to_vec_pretty(&snapshot)?;
    fs::write(&resolved, &bytes)?;
    files["config"] = json!(resolved);
    let manifest = root.join("manifest.json");
    files["manifest"] = json!(manifest);
    let mut paths = Vec::new();
    for item in files.as_object_mut().unwrap().values_mut() {
        let items = match item {
            Value::Array(a) => a.as_mut_slice(),
            v => std::slice::from_mut(v),
        };
        for value in items {
            let path = Path::new(value.as_str().unwrap())
                .strip_prefix(root)
                .map_err(io::Error::other)?
                .to_owned();
            *value = json!(dir.join(&path));
            paths.push(path);
        }
    }
    paths.sort();
    let metadata = json!({
        "schema_version":1,"simulator":env!("CARGO_PKG_NAME"),"version":env!("CARGO_PKG_VERSION"),
        "git_commit":env!("OPENTSIOLKOVSKY_REVISION"),"command":command,"parameters":parameters,
        "platform":format!("{}-{}",std::env::consts::ARCH,std::env::consts::OS),
        "config_sha256":format!("{:x}",Sha256::digest(&bytes)),
        "elapsed_ms":elapsed.as_secs_f64()*1000.0,
        "created_unix_s":SystemTime::now().duration_since(UNIX_EPOCH).map_err(io::Error::other)?.as_secs(),
        "files":paths,
    });
    fs::write(manifest, serde_json::to_vec_pretty(&metadata)?)?;
    publish(dir, root, &paths)?;
    Ok(files)
}

fn publish(dir: &Path, root: &Path, paths: &[PathBuf]) -> io::Result<()> {
    let lock = dir.join(".ots.lock");
    let guard = fs::File::create_new(&lock)?;
    let result = publish_locked(dir, root, paths);
    drop(guard);
    fs::remove_file(lock)?;
    result
}

fn publish_locked(dir: &Path, root: &Path, paths: &[PathBuf]) -> io::Result<()> {
    let conflict = |path: &Path| {
        io::Error::new(
            io::ErrorKind::AlreadyExists,
            format!(
                "would mix or replace incompatible output {}. Use --auto-dir or a fresh -o directory",
                path.display()
            ),
        )
    };
    // New artifact names may belong to another application in a shared directory.
    let previous = dir.join("manifest.json");
    if previous.is_symlink() {
        return Err(conflict(&previous));
    }
    if previous.exists() {
        let metadata: Value =
            serde_json::from_reader(fs::File::open(&previous)?).map_err(|_| conflict(&previous))?;
        if metadata["simulator"] != env!("CARGO_PKG_NAME") || metadata["schema_version"] != 1 {
            return Err(conflict(&previous));
        }
    } else if dir.join("config.resolved.json").exists() {
        return Err(conflict(&dir.join("config.resolved.json")));
    }
    let bodies = dir.join("bodies");
    if bodies.is_symlink() {
        return Err(conflict(&bodies));
    }
    if bodies.exists() {
        for entry in fs::read_dir(&bodies)? {
            let entry = entry?;
            if entry.path().extension().is_some_and(|ext| ext == "csv")
                && !paths.contains(&Path::new("bodies").join(entry.file_name()))
            {
                return Err(conflict(&entry.path()));
            }
        }
    }
    for name in [
        "summary.json",
        "events.csv",
        "trajectory.csv",
        "montecarlo_summary.json",
        "montecarlo_cases.csv",
    ] {
        if dir.join(name).exists() && !paths.contains(&PathBuf::from(name)) {
            return Err(conflict(&dir.join(name)));
        }
    }
    for path in paths {
        let dest = dir.join(path);
        if dest.is_symlink() || (dest.exists() && !dest.is_file()) {
            return Err(conflict(&dest));
        }
    }
    if root.join("bodies").exists() {
        fs::create_dir_all(&bodies)?;
    }
    let manifest = dir.join("manifest.json");
    if manifest.exists() {
        fs::remove_file(&manifest)?;
    }
    for path in paths {
        if path != Path::new("manifest.json") {
            fs::rename(root.join(path), dir.join(path))?;
        }
    }
    fs::rename(root.join("manifest.json"), manifest)
}
