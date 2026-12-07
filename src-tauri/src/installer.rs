use serde_json::{json, Map, Value};
use std::fs::OpenOptions;
use std::io::Write;
use std::path::Path;
use winreg::enums::{HKEY_LOCAL_MACHINE, KEY_ALL_ACCESS, KEY_READ, REG_DWORD, REG_MULTI_SZ, REG_SZ};
use winreg::{RegKey, RegValue};

use crate::config;
use crate::i18n::{t, tf, Lang};
use crate::sec;
use crate::services;
use crate::state::{self, CLSID, KEY_DISABLEFX};

const APO_DLL: &[u8] = include_bytes!("../resources/MusixAPO.dll");

pub fn apo_outdated() -> bool {
    match std::fs::read(config::program_dir().join("MusixAPO.dll")) {
        Ok(bytes) => bytes != APO_DLL,
        Err(_) => false,
    }
}

pub struct Log {
    file: Option<std::fs::File>,
    lang: Lang,
}

impl Log {
    fn new(lang: Lang) -> Log {
        let _ = std::fs::create_dir_all(config::data_dir());
        let file = OpenOptions::new().create(true).write(true).truncate(true).open(config::log_path()).ok();
        Log { file, lang }
    }
    pub fn line(&mut self, s: impl AsRef<str>) {
        let s = s.as_ref();
        eprintln!("{s}");
        if let Some(f) = self.file.as_mut() {
            let _ = writeln!(f, "{s}");
            let _ = f.flush();
        }
    }
    fn msg(&mut self, key: &str, args: &[&str]) {
        let s = tf(self.lang, key, args);
        self.line(s);
    }
}

pub fn elevated_main(args: &[String]) -> i32 {
    let mut lang = Lang::Pt;
    let mut after = false;
    let mut i = 2;
    while i < args.len() {
        match args[i].as_str() {
            "--lang" if i + 1 < args.len() => { lang = Lang::parse(&args[i + 1]); i += 1; }
            "--after" => after = true,
            _ => {}
        }
        i += 1;
    }
    let mut log = Log::new(lang);
    let action = args.first().cloned().unwrap_or_default();
    let guid = args.get(1).cloned().unwrap_or_default();
    if !state::valid_guid(&guid) {
        let m = tf(lang, "invalid_endpoint", &[&guid]);
        log.msg("error", &[&m]);
        return 2;
    }
    let r = match action.as_str() {
        "install" => install(&guid, after, &mut log),
        "uninstall" => uninstall(&guid, &mut log),
        _ => Err(tf(lang, "unknown_action", &[&action])),
    };
    match r {
        Ok(()) => { log.msg("ok", &[]); 0 }
        Err(e) => { log.msg("error", &[&e]); 1 }
    }
}

fn open_fx(lang: Lang, guid: &str, write: bool) -> Result<RegKey, String> {
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    hklm.open_subkey_with_flags(state::fx_subkey(guid), if write { KEY_ALL_ACCESS } else { KEY_READ })
        .map_err(|e| tf(lang, "open_fx", &[&e.to_string()]))
}

fn snapshot(fx: &RegKey) -> Map<String, Value> {
    let mut m = Map::new();
    for name in state::all_keys() {
        if let Ok(rv) = fx.get_raw_value(&name) {
            let (kind, value) = match rv.vtype {
                REG_SZ => ("String", json!(decode_sz(&rv))),
                REG_MULTI_SZ => ("MultiString", json!(decode_multi(&rv))),
                REG_DWORD => ("DWord", json!(decode_dword(&rv))),
                _ => continue,
            };
            m.insert(name, json!({ "Kind": kind, "Value": value }));
        }
    }
    m
}

fn decode_sz(rv: &RegValue) -> String {
    let u: Vec<u16> = rv.bytes.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
    let end = u.iter().position(|&c| c == 0).unwrap_or(u.len());
    String::from_utf16_lossy(&u[..end])
}

fn decode_multi(rv: &RegValue) -> Vec<String> {
    let u: Vec<u16> = rv.bytes.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
    u.split(|&c| c == 0).filter(|s| !s.is_empty()).map(String::from_utf16_lossy).collect()
}

fn decode_dword(rv: &RegValue) -> u32 {
    let mut b = [0u8; 4];
    b.copy_from_slice(&rv.bytes[..4.min(rv.bytes.len())]);
    u32::from_le_bytes(b)
}

fn value_strings(v: &Value) -> Vec<String> {
    match v {
        Value::Array(a) => a.iter().filter_map(|x| x.as_str().map(String::from)).filter(|s| !s.is_empty()).collect(),
        Value::String(s) if !s.is_empty() => vec![s.clone()],
        _ => vec![],
    }
}

fn restore_value(lang: Lang, fx: &RegKey, name: &str, entry: &Value) -> Result<(), String> {
    let kind = entry.get("Kind").and_then(|k| k.as_str()).unwrap_or("String");
    let value = entry.get("Value").cloned().unwrap_or(Value::Null);
    let r = match kind {
        "MultiString" => fx.set_value(name, &value_strings(&value)),
        "DWord" => fx.set_value(name, &(value.as_u64().unwrap_or(0) as u32)),
        _ => fx.set_value(name, &value.as_str().unwrap_or("").to_string()),
    };
    r.map_err(|e| tf(lang, "restore_value", &[name, &e.to_string()]))
}

fn read_backup(lang: Lang, path: &Path) -> Result<Map<String, Value>, String> {
    let text = std::fs::read_to_string(path).map_err(|e| tf(lang, "read_backup", &[&e.to_string()]))?;
    let text = text.trim_start_matches('\u{feff}');
    let v: Value = serde_json::from_str(text).map_err(|e| tf(lang, "bad_backup", &[&e.to_string()]))?;
    match v {
        Value::Object(m) => Ok(m),
        _ => Err(tf(lang, "bad_backup", &["json"])),
    }
}

fn orig_list(orig: &Map<String, Value>, fx: &RegKey, composite: &str, legacy: &str) -> Vec<String> {
    if let Some(e) = orig.get(composite) {
        return value_strings(e.get("Value").unwrap_or(&Value::Null));
    }
    if let Some(e) = orig.get(legacy) {
        return value_strings(e.get("Value").unwrap_or(&Value::Null));
    }
    if let Ok(rv) = fx.get_raw_value(composite) {
        if rv.vtype == REG_MULTI_SZ {
            return decode_multi(&rv).into_iter().filter(|c| !c.eq_ignore_ascii_case(CLSID)).collect();
        }
    }
    if let Ok(rv) = fx.get_raw_value(legacy) {
        if rv.vtype == REG_SZ {
            let s = decode_sz(&rv);
            if !s.is_empty() && !s.eq_ignore_ascii_case(CLSID) {
                return vec![s];
            }
        }
    }
    vec![]
}

fn keys_we_create() -> Vec<String> {
    vec![state::key_mfx(), state::key_csfx(), state::key_cmfx(), state::key_cefx()]
}

fn set_list(lang: Lang, fx: &RegKey, name: &str, list: &[String]) -> Result<(), String> {
    fx.set_value(name, &list.to_vec()).map_err(|e| tf(lang, "write_value", &[name, &e.to_string()]))
}

fn delete_if_present(lang: Lang, fx: &RegKey, name: &str) -> Result<bool, String> {
    if fx.get_raw_value(name).is_ok() {
        fx.delete_value(name).map_err(|e| tf(lang, "delete_value", &[name, &e.to_string()]))?;
        return Ok(true);
    }
    Ok(false)
}

struct AudioStopped(Vec<String>);
impl Drop for AudioStopped {
    fn drop(&mut self) {
        let _ = services::start_audio(&self.0);
    }
}

fn stop_audio(log: &mut Log) -> Result<AudioStopped, String> {
    log.msg("stopping_audio", &[]);
    let mut audio = AudioStopped(Vec::new());
    if let Err(e) = services::stop_audio(&mut audio.0) {
        return Err(tf(log.lang, "stop_audio_failed", &[&e]));
    }
    if !audio.0.is_empty() {
        log.msg("dependents_stopped", &[&audio.0.join(", ")]);
    }
    Ok(audio)
}

fn start_audio(log: &mut Log, audio: &AudioStopped) -> Result<(), String> {
    log.msg("starting_audio", &[]);
    let warnings = services::start_audio(&audio.0).map_err(|e| tf(log.lang, "start_audio_failed", &[&e]))?;
    for w in warnings {
        log.msg("warning", &[&w]);
    }
    Ok(())
}

fn prepare_fx_key(lang: Lang, guid: &str) -> Result<RegKey, String> {
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let ep_sub = state::endpoint_subkey(guid);
    let fx_sub = state::fx_subkey(guid);
    sec::own_registry_key(&ep_sub)?;
    let ep = hklm.open_subkey_with_flags(&ep_sub, KEY_ALL_ACCESS).map_err(|e| tf(lang, "open_endpoint", &[&e.to_string()]))?;
    ep.create_subkey_with_flags("FxProperties", KEY_READ).map_err(|e| tf(lang, "create_fx", &[&e.to_string()]))?;
    sec::own_registry_key(&fx_sub)?;
    open_fx(lang, guid, true)
}

fn install(guid: &str, after: bool, log: &mut Log) -> Result<(), String> {
    let lang = log.lang;
    log.msg("installing", &[guid]);
    RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(state::endpoint_subkey(guid))
        .map_err(|_| t(lang, "endpoint_missing"))?;

    sec::enable_privilege("SeTakeOwnershipPrivilege")?;
    sec::enable_privilege("SeRestorePrivilege")?;
    sec::enable_privilege("SeBackupPrivilege")?;

    let program_dir = config::program_dir();
    let data_dir = config::data_dir();
    std::fs::create_dir_all(&program_dir).map_err(|e| tf(lang, "create_dir", &[&program_dir.display().to_string(), &e.to_string()]))?;
    std::fs::create_dir_all(&data_dir).map_err(|e| tf(lang, "create_dir", &[&data_dir.display().to_string(), &e.to_string()]))?;
    sec::open_data_dir(&data_dir)?;
    log.msg("data_dir", &[&data_dir.display().to_string()]);
    if !config::cfg_path().exists() {
        std::fs::write(config::cfg_path(), config::config_text(&config::Config::default()))
            .map_err(|e| tf(lang, "write_cfg", &[&e.to_string()]))?;
    }

    let audio = stop_audio(log)?;
    let fx = prepare_fx_key(lang, guid)?;

    let backup = state::backup_path(guid);
    let orig = if backup.exists() {
        log.msg("backup_existing", &[&backup.display().to_string()]);
        read_backup(lang, &backup)?
    } else {
        let m = snapshot(&fx);
        let text = serde_json::to_string_pretty(&Value::Object(m.clone())).map_err(|e| tf(lang, "write_backup", &[&e.to_string()]))?;
        std::fs::write(&backup, text).map_err(|e| tf(lang, "write_backup", &[&e.to_string()]))?;
        log.msg("backup_saved", &[&backup.display().to_string()]);
        m
    };

    let dll_dst = program_dir.join("MusixAPO.dll");
    let mut last = Ok(());
    for _ in 0..10 {
        last = std::fs::write(&dll_dst, APO_DLL);
        if last.is_ok() { break; }
        std::thread::sleep(std::time::Duration::from_millis(300));
    }
    last.map_err(|e| tf(lang, "write_dll", &[&dll_dst.display().to_string(), &e.to_string()]))?;
    sec::dll_register(&dll_dst, true)?;
    log.msg("apo_registered", &[&dll_dst.display().to_string()]);

    let key_mfx = state::key_mfx();
    let key_cmfx = state::key_cmfx();
    let composite_mode = orig.contains_key(&key_cmfx);
    if composite_mode {
        let others: Vec<String> = orig_list(&orig, &fx, &key_cmfx, &key_mfx)
            .into_iter()
            .filter(|c| !c.eq_ignore_ascii_case(CLSID))
            .collect();
        let mut mfx = Vec::new();
        if after { mfx.extend(others.clone()); mfx.push(CLSID.to_string()); } else { mfx.push(CLSID.to_string()); mfx.extend(others.clone()); }
        set_list(lang, &fx, &key_cmfx, &mfx)?;
        log.msg("mfx_composite", &[&mfx.join(" -> ")]);
        match orig.get(&key_mfx) {
            Some(e) => restore_value(lang, &fx, &key_mfx, e)?,
            None => { delete_if_present(lang, &fx, &key_mfx)?; }
        }
    } else {
        let previous = orig_list(&orig, &fx, &key_cmfx, &key_mfx);
        fx.set_value(&key_mfx, &CLSID.to_string()).map_err(|e| tf(lang, "write_value", &[&key_mfx, &e.to_string()]))?;
        if previous.is_empty() {
            log.msg("mfx_legacy_empty", &[]);
        } else {
            log.msg("mfx_legacy_replace", &[&previous.join(", ")]);
        }
        for comp in [state::key_csfx(), key_cmfx.clone(), state::key_cefx()] {
            if !orig.contains_key(&comp) {
                delete_if_present(lang, &fx, &comp)?;
            }
        }
    }
    if fx.get_raw_value(KEY_DISABLEFX).is_ok() {
        fx.set_value(KEY_DISABLEFX, &0u32).map_err(|e| tf(lang, "write_value", &[KEY_DISABLEFX, &e.to_string()]))?;
    }

    start_audio(log, &audio)?;
    log.msg("installed", &[]);
    Ok(())
}

fn uninstall(guid: &str, log: &mut Log) -> Result<(), String> {
    let lang = log.lang;
    log.msg("removing", &[guid]);
    let backup = state::backup_path(guid);
    if !backup.exists() {
        return Err(tf(lang, "no_backup", &[&backup.display().to_string()]));
    }
    sec::enable_privilege("SeTakeOwnershipPrivilege")?;
    sec::enable_privilege("SeRestorePrivilege")?;
    let orig = read_backup(lang, &backup)?;
    let audio = stop_audio(log)?;
    let fx = prepare_fx_key(lang, guid)?;

    let removable = keys_we_create();
    for name in state::all_keys() {
        match orig.get(&name) {
            Some(e) => { restore_value(lang, &fx, &name, e)?; log.msg("restored", &[&name]); }
            None => {
                if removable.contains(&name) && delete_if_present(lang, &fx, &name)? {
                    log.msg("removed", &[&name]);
                }
            }
        }
    }
    std::fs::remove_file(&backup).map_err(|e| tf(lang, "delete_backup", &[&e.to_string()]))?;

    let remaining = std::fs::read_dir(config::data_dir())
        .map(|d| d.flatten().filter(|e| e.file_name().to_string_lossy().starts_with("backup-")).count())
        .unwrap_or(0);
    if remaining == 0 {
        let dll = config::program_dir().join("MusixAPO.dll");
        if dll.is_file() {
            match sec::dll_register(&dll, false) {
                Ok(()) => log.msg("com_unregistered", &[]),
                Err(e) => log.msg("warning", &[&e]),
            }
        }
    } else {
        log.msg("remaining", &[&remaining.to_string()]);
    }

    start_audio(log, &audio)?;
    log.msg("removed_done", &[]);
    Ok(())
}
