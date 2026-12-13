//! CLI-only comparison of archived results and numerical refinement runs.
use super::{AgentError, ErrorKind, ExitCode, Path, Value, print_json, print_warnings, read_input};
use openTsiolkovsky::{Vehicle, config::Integrator, output::Summary, simulate};
use serde_json::json;
use std::{collections::BTreeSet, fs};

#[derive(clap::Args)]
pub struct Checks {
    /// Return exit code 1 if differences exceed tolerance
    #[arg(long)]
    check: bool,
    /// Print a machine-readable report
    #[arg(long)]
    pub json: bool,
}

#[derive(Clone, Copy)]
pub struct Tolerance {
    pub abs: f64,
    pub rel: f64,
}

impl Tolerance {
    fn validate(self) -> Result<(), AgentError> {
        if [self.abs, self.rel]
            .iter()
            .all(|x| x.is_finite() && *x >= 0.0)
        {
            Ok(())
        } else {
            Err(AgentError::new(
                ErrorKind::InvalidArgument,
                "tolerances must be finite and non-negative",
            ))
        }
    }
}

/// Compare JSON recursively. Missing entries are different from explicit nulls.
fn changes(path: &str, a: Option<&Value>, b: Option<&Value>, tol: Tolerance, out: &mut Vec<Value>) {
    if a == b {
        return;
    }
    match (a, b) {
        (Some(Value::Object(x)), Some(Value::Object(y))) => {
            for key in x.keys().chain(y.keys()).collect::<BTreeSet<_>>() {
                let escaped = key.replace('~', "~0").replace('/', "~1");
                changes(
                    &format!("{path}/{escaped}"),
                    x.get(key),
                    y.get(key),
                    tol,
                    out,
                );
            }
        }
        (Some(Value::Array(x)), Some(Value::Array(y))) => {
            for i in 0..x.len().max(y.len()) {
                changes(&format!("{path}/{i}"), x.get(i), y.get(i), tol, out);
            }
        }
        _ => {
            let mut change = json!({"path":path,"before":a,"after":b,"kind":match (a,b){
                (None,_)=>"added",(_,None)=>"removed",_=>"changed"
            }});
            if let (Some(x), Some(y)) = (a.and_then(Value::as_f64), b.and_then(Value::as_f64)) {
                let delta = y - x;
                // Never tolerate a changed input, version, seed or count.
                if !path.starts_with("/config/")
                    && !path.starts_with("/manifest/")
                    && !matches!(
                        path.rsplit('/').next(),
                        Some(
                            "seed"
                                | "cases"
                                | "failed_cases"
                                | "completed_cases"
                                | "impacts"
                                | "stage"
                        )
                    )
                    && !path.starts_with("/summary/failure_reasons/")
                    && !path.starts_with("/summary/dispersion/")
                    && (tol.abs > 0.0 || tol.rel > 0.0)
                    && delta.abs() <= tol.abs + tol.rel * x.abs().max(y.abs())
                {
                    return;
                }
                change["delta"] = json!(delta);
            }
            out.push(change);
        }
    }
}

// Match repeated events by occurrence, so an insertion does not shift every later event.
fn index_records(summary: &mut Value) {
    for (field, keys) in [
        ("events", &["stage", "kind", "body"][..]),
        ("bodies", &["id"][..]),
        ("statistics", &["body"][..]),
    ] {
        let Some(items) = summary.get_mut(field) else {
            continue;
        };
        let Some(rows) = items.as_array() else {
            continue;
        };
        let mut map = json!({});
        for row in rows {
            let key = keys
                .iter()
                .map(|k| {
                    row[*k]
                        .as_str()
                        .map(str::to_owned)
                        .unwrap_or_else(|| row[*k].to_string())
                })
                .collect::<Vec<_>>()
                .join(":");
            if map.get(&key).is_none() {
                map[&key] = json!([]);
            }
            map[&key].as_array_mut().unwrap().push(row.clone());
        }
        *items = map;
    }
}

fn read(path: &Path) -> Result<Value, AgentError> {
    let err =
        |message: String| AgentError::new(ErrorKind::Io, format!("{}: {message}", path.display()));
    let data = fs::read(path).map_err(|e| err(e.to_string()))?;
    let obj: Value = serde_json::from_slice(&data).map_err(|e| err(e.to_string()))?;
    if !obj.is_object() {
        return Err(err("expected a JSON object".into()));
    }
    Ok(obj)
}

fn archive(path: &Path) -> Result<Value, AgentError> {
    let mut result = json!({});
    let summary = if path.is_dir() {
        let run = path.join("summary.json");
        let mc = path.join("montecarlo_summary.json");
        if run.exists() && mc.exists() {
            return Err(AgentError::new(
                ErrorKind::Io,
                "ambiguous directory: specify one summary file",
            ));
        }
        for (key, name) in [
            ("config", "config.resolved.json"),
            ("manifest", "manifest.json"),
        ] {
            let file = path.join(name);
            if file
                .try_exists()
                .map_err(|e| AgentError::new(ErrorKind::Io, e.to_string()))?
            {
                let mut value = read(&file)?;
                if key == "manifest" {
                    for field in ["elapsed_ms", "created_unix_s", "files", "config_sha256"] {
                        value.as_object_mut().unwrap().remove(field);
                    }
                }
                result[key] = value;
            }
        }
        if mc.exists() { mc } else { run }
    } else {
        path.to_owned()
    };
    let mut value = read(&summary)?;
    if !(value["events"].is_array() && value["maxima"].is_object()
        || value["statistics"].is_array() && value["cases"].is_u64())
    {
        return Err(AgentError::new(
            ErrorKind::Io,
            format!(
                "{}: expected a flight or Monte Carlo summary",
                summary.display()
            ),
        ));
    }
    index_records(&mut value);
    result["summary"] = value;
    Ok(result)
}

fn finish(checks: &Checks, report: Value, passed: bool) -> ExitCode {
    if checks.json {
        print_json(&report);
    } else {
        if let Some(runs) = report["runs"].as_array() {
            print_warnings(&report);
            for run in runs {
                let method = &run["integrator"];
                let settings = if method["method"] == "rk4" {
                    format!("RK4  step={} s", method["step_s"])
                } else {
                    format!(
                        "RK45 abs={:.3e} rel={:.3e}",
                        method["abs_tol"].as_f64().unwrap(),
                        method["rel_tol"].as_f64().unwrap()
                    )
                };
                println!(
                    "{:<14} {settings}  output={} s  forced steps={}",
                    run["name"].as_str().unwrap(),
                    run["output_step_s"],
                    run["forced_steps"]
                );
            }
        }
        for group in report["comparisons"].as_array().unwrap() {
            let differences = group["differences"].as_array().unwrap();
            println!(
                "{}: {} differences",
                group["name"].as_str().unwrap(),
                differences.len()
            );
            for d in differences.iter().take(30) {
                println!(
                    "  {} {}  {} -> {}",
                    d["kind"].as_str().unwrap(),
                    d["path"].as_str().unwrap(),
                    d["before"],
                    d["after"]
                );
            }
            if differences.len() > 30 {
                println!("  ... use --json for the full list");
            }
        }
        println!("{}", if passed { "PASS" } else { "FAIL" });
    }
    if checks.check && !passed {
        ExitCode::FAILURE
    } else {
        ExitCode::SUCCESS
    }
}

fn comparison(name: &str, a: &Value, b: &Value, tol: Tolerance) -> Value {
    let mut differences = Vec::new();
    changes("", Some(a), Some(b), tol, &mut differences);
    json!({"name":name,"passed":differences.is_empty(),"differences":differences})
}

pub fn diff(a: &Path, b: &Path, tol: Tolerance, checks: &Checks) -> Result<ExitCode, AgentError> {
    tol.validate()?;
    let group = comparison("archive", &archive(a)?, &archive(b)?, tol);
    let passed = group["passed"] == true;
    Ok(finish(
        checks,
        json!({"status":"ok","passed":passed,"abs_tol":tol.abs,"rel_tol":tol.rel,"comparisons":[group]}),
        passed,
    ))
}

fn metrics(v: &Vehicle) -> Result<(Value, usize), AgentError> {
    let flight = simulate(v);
    let error = || AgentError::new(ErrorKind::Simulation, "empty or non-finite trajectory");
    if flight.has_non_finite_state() {
        return Err(error());
    }
    let s = Summary::new(v, &flight).ok_or_else(error)?;
    let mut result = json!({
        "termination":s.termination,
        "final_altitude_m":s.final_state.altitude_m,
        "final_speed_mps":s.final_state.speed_earth_mps,
        "max_altitude_m":s.maxima.altitude_m.value,
        "max_dynamic_pressure_pa":s.maxima.dynamic_pressure_pa.value,
        "events":s.events.iter().map(|e|json!({"kind":e.kind,"stage":e.stage,"body":e.body,"time_s":e.time_s})).collect::<Vec<_>>(),
        "bodies":s.bodies.iter().map(|b|json!({"id":b.id,"termination":b.termination})).collect::<Vec<_>>(),
    });
    index_records(&mut result);
    Ok((result, flight.forced_steps))
}

pub fn convergence(config: &str, tol: Tolerance, checks: &Checks) -> Result<ExitCode, AgentError> {
    tol.validate()?;
    let loaded = read_input(config)?.load()?;
    let mut vehicle = loaded.vehicle;
    let mut runs = Vec::new();

    let mut passed = true;
    for (i, name) in ["baseline", "fine", "finer", "dense_output"]
        .into_iter()
        .enumerate()
    {
        if i == 3 {
            vehicle.output_step *= 0.5;
        } else {
            vehicle.integrator = match vehicle.integrator.resolved(vehicle.output_step) {
                Integrator::Rk4 { step_s } => {
                    let step = step_s.expect("resolved RK4 step");
                    // A configured maximum above the output interval is never reached.
                    let step = if i == 0 {
                        step
                    } else {
                        step.min(vehicle.output_step) / 2.0
                    };
                    if step <= 0.0 {
                        return Err(AgentError::new(
                            ErrorKind::InvalidArgument,
                            "step underflow",
                        ));
                    }
                    Integrator::Rk4 { step_s: Some(step) }
                }
                Integrator::Rk45 { abs_tol, rel_tol } => {
                    let factor = if i == 0 { 1.0 } else { 0.1 };
                    if (abs_tol + rel_tol) * factor == 0.0 {
                        return Err(AgentError::new(
                            ErrorKind::InvalidArgument,
                            "tolerance underflow",
                        ));
                    }
                    Integrator::Rk45 {
                        abs_tol: abs_tol * factor,
                        rel_tol: rel_tol * factor,
                    }
                }
            };
        }
        let (value, forced) = metrics(&vehicle)?;
        passed &= forced == 0;

        runs.push(json!({
            "name":name, "integrator":vehicle.integrator,
            "output_step_s":vehicle.output_step, "forced_steps":forced,
            "metrics":value
        }));
    }
    let comparisons: Vec<_> = runs
        .windows(2)
        .zip(["baseline_to_fine", "fine_to_finer", "output_sampling"])
        .map(|(pair, name)| comparison(name, &pair[0]["metrics"], &pair[1]["metrics"], tol))
        .collect();
    passed &= comparisons.iter().all(|c| c["passed"] == true);
    Ok(finish(
        checks,
        json!({"status":"ok","passed":passed,"abs_tol":tol.abs,"rel_tol":tol.rel,
        "runs":runs,"comparisons":comparisons,"warnings":loaded.warnings}),
        passed,
    ))
}
