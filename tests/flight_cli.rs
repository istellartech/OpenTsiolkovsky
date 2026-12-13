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
