#![cfg(all(feature = "cli", not(target_arch = "wasm32")))]
use serde_json::Value;
use std::{path::Path, process::Command};

fn cli(dir: &Path) -> Command {
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_openTsiolkovsky-cli"));
    cmd.current_dir(dir);
    cmd
}

fn example(name: &str) -> String {
    format!("{}/examples/{name}.json", env!("CARGO_MANIFEST_DIR"))
}

fn json(cmd: &mut Command) -> Value {
    let out = cmd.arg("--json").output().unwrap();
    assert!(out.status.success(), "{out:?}");
    serde_json::from_slice(&out.stdout).unwrap()
}

#[test]
fn intervals_and_events_preserve_identifiers() {
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path();
    let out = cli(dir).args(["run", &example("h2a202")]).output().unwrap();
    assert!(out.status.success(), "{out:?}");
    let human = String::from_utf8(out.stdout).unwrap();
    assert!(human.contains("stage1 (SRB-A ×2)") && human.contains("[3] Stage 2"));
    let summary: Value =
        serde_json::from_slice(&std::fs::read(dir.join("output/summary.json")).unwrap()).unwrap();
    let mut csv = csv::Reader::from_path(dir.join("output/events.csv")).unwrap();
    let rows = csv.records().collect::<Result<Vec<_>, _>>().unwrap();
    let events = summary["events"].as_array().unwrap();
    assert_eq!(rows.len(), events.len());
    for (row, event) in rows.iter().zip(events) {
        assert_eq!(row.len(), 14);
        assert_eq!(row[0], event["kind"]);
        assert_eq!(row[1].parse::<u64>().unwrap(), event["stage"]);
        if !row[13].is_empty() {
            assert_eq!(
                serde_json::from_str::<Value>(&row[13]).unwrap(),
                event["orbit"]
            );
        }
    }
    assert_eq!(summary["bodies"][0]["termination"]["reason"], "impact");
}

#[test]
fn early_stop_near_pad_is_not_an_impact() {
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path();
    let mut config: Value = serde_json::from_str(include_str!("../examples/momo.json")).unwrap();
    config["launch"]["altitude_m"] = 0.into();
    config["simulation"]["end_time_s"] = 0.05.into();
    std::fs::write(dir.join("short.json"), config.to_string()).unwrap();
    let result = json(cli(dir).args(["run", "short.json"]));
    assert_eq!(
        result["summary"]["termination"]["reason"],
        "simulation_time_limit"
    );
    assert!(result["summary"]["impact"].is_null());
}

#[test]
fn archive_replays_without_original_tables() {
    use sha2::{Digest, Sha256};
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path();
    let result = json(cli(dir).args(["run", &example("SS-520-4/ss520_4"), "--auto-dir"]));
    let files = &result["files"];
    let read = |key: &str| std::fs::read(dir.join(files[key].as_str().unwrap())).unwrap();
    let manifest: Value = serde_json::from_slice(&read("manifest")).unwrap();
    assert_eq!(
        manifest["config_sha256"],
        format!("{:x}", Sha256::digest(read("config")))
    );
    let replay = json(cli(dir).args(["run", files["config"].as_str().unwrap(), "--no-files"]));
    assert!(replay.get("files").is_none());
    assert_eq!(result["summary"], replay["summary"]);
}

#[test]
fn prevent_stale_files_and_respect_no_clobber() {
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path();
    let run = || {
        let mut c = cli(dir);
        c.args(["run", &example("momo")]);
        c
    };
    json(run().arg("--no-files"));
    assert!(!dir.join("output").exists());
    json(run().arg("--no-clobber"));
    assert_eq!(
        run().arg("--no-clobber").output().unwrap().status.code(),
        Some(1)
    );
    let stale = dir.join("output/bodies");
    std::fs::create_dir(&stale).unwrap();
    std::fs::write(stale.join("stage1.csv"), "previous").unwrap();
    assert_eq!(run().output().unwrap().status.code(), Some(1));
    assert_eq!(
        std::fs::read_to_string(stale.join("stage1.csv")).unwrap(),
        "previous"
    );
    json(run().arg("--auto-dir"));
}

#[test]
fn failed_draws_are_traceable_and_excluded() {
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path();
    std::fs::write(dir.join("dispersion.json"), r#"{"mass_percent":1000}"#).unwrap();
    let result = json(cli(dir).args([
        "monte-carlo",
        &example("momo"),
        "-n",
        "12",
        "--dispersion",
        "dispersion.json",
    ]));
    let failed = result["failed_cases"].as_u64().unwrap();
    assert!(failed > 0 && failed < 12);
    assert_eq!(result["completed_cases"], 12 - failed);
    assert_eq!(result["failure_reasons"]["invalid_stage_mass"], failed);
    let mut csv = csv::Reader::from_path(dir.join("output/montecarlo_cases.csv")).unwrap();
    let col = csv
        .headers()
        .unwrap()
        .iter()
        .position(|s| s == "max_altitude_m")
        .unwrap();
    for row in csv.records() {
        let row = row.unwrap();
        assert_eq!(
            row[col].is_empty(),
            result["failures"].get(&row[0]).is_some()
        );
    }
}
