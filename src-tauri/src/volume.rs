use serde::Serialize;
use windows::core::{GUID, PCWSTR};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Volume {
    pub level: f32,
    pub balance: f32,
    pub muted: bool,
    pub channels: u32,
}

fn with_endpoint<T>(guid: &str, f: impl FnOnce(&IAudioEndpointVolume) -> windows::core::Result<T>) -> Result<T, String> {
    unsafe {
        let inited = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let r = (|| {
            let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let id: Vec<u16> = format!("{{0.0.0.00000000}}.{}", guid.to_ascii_lowercase())
                .encode_utf16()
                .chain(std::iter::once(0))
                .collect();
            let dev = en.GetDevice(PCWSTR(id.as_ptr()))?;
            let vol: IAudioEndpointVolume = dev.Activate(CLSCTX_ALL, None)?;
            f(&vol)
        })();
        if inited {
            CoUninitialize();
        }
        r.map_err(|e| format!("err.volume|{e}"))
    }
}

fn side(ch: u32, n: u32) -> i32 {
    match (n, ch) {
        (4, 2) => -1,
        (4, 3) => 1,
        (_, 0) | (_, 4) | (_, 6) => -1,
        (_, 1) | (_, 5) | (_, 7) => 1,
        _ => 0,
    }
}

pub fn get(guid: &str) -> Result<Volume, String> {
    with_endpoint(guid, |v| unsafe {
        let level = v.GetMasterVolumeLevelScalar()?;
        let muted = v.GetMute()?.as_bool();
        let channels = v.GetChannelCount()?;
        let balance = if channels >= 2 {
            let l = v.GetChannelVolumeLevelScalar(0)?;
            let r = v.GetChannelVolumeLevelScalar(1)?;
            if l.max(r) <= 0.0001 {
                0.0
            } else if l >= r {
                -(1.0 - r / l)
            } else {
                1.0 - l / r
            }
        } else {
            0.0
        };
        Ok(Volume { level, balance, muted, channels })
    })
}

pub fn set_level(guid: &str, level: f32) -> Result<(), String> {
    with_endpoint(guid, |v| unsafe {
        v.SetMasterVolumeLevelScalar(level.clamp(0.0, 1.0), std::ptr::null::<GUID>())?;
        if v.GetMute()?.as_bool() {
            v.SetMute(false, std::ptr::null::<GUID>())?;
        }
        Ok(())
    })
}

pub fn set_balance(guid: &str, balance: f32) -> Result<(), String> {
    with_endpoint(guid, |v| unsafe {
        let n = v.GetChannelCount()?;
        if n < 2 {
            return Ok(());
        }
        let m = v.GetMasterVolumeLevelScalar()?;
        let b = balance.clamp(-1.0, 1.0);
        let left = m * (1.0 - b.max(0.0));
        let right = m * (1.0 - (-b).max(0.0));
        for ch in 0..n {
            let level = match side(ch, n) {
                -1 => left,
                1 => right,
                _ => m,
            };
            v.SetChannelVolumeLevelScalar(ch, level, std::ptr::null::<GUID>())?;
        }
        Ok(())
    })
}

pub fn set_mute(guid: &str, muted: bool) -> Result<(), String> {
    with_endpoint(guid, |v| unsafe { v.SetMute(muted, std::ptr::null::<GUID>()) })
}
