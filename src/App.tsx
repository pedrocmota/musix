import {useCallback, useEffect, useRef, useState} from "react"
import {invoke} from "@tauri-apps/api/core"
import {getVersion} from "@tauri-apps/api/app"
import {getCurrentWindow, LogicalSize} from "@tauri-apps/api/window"
import type {ActionResult, Config, Output, Status, Volume} from "./types"
import {LANGS, useI18n, type Lang} from "./i18n"

const DEFAULT_CONFIG: Config = {enabled: true, voiceCancel: false, pitch: 0, order: 0}
const OUTPUT_KEY = "musix.output"
const MAX_H = 900

function savedOutput(): string | null {
  try {
    return localStorage.getItem(OUTPUT_KEY)
  } catch {
    return null
  }
}

const Logo = () => {
  return (
    <svg className="logo" viewBox="0 0 1024 1024" aria-hidden="true">
      <defs>
        <linearGradient id="lbg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1b1535" />
          <stop offset="1" stopColor="#0d0b1a" />
        </linearGradient>
        <linearGradient id="lm" gradientUnits="userSpaceOnUse" x1="200" y1="760" x2="824" y2="300">
          <stop offset="0" stopColor="#7c3aed" />
          <stop offset="0.55" stopColor="#c026d3" />
          <stop offset="1" stopColor="#fb7185" />
        </linearGradient>
      </defs>
      <rect x="64" y="64" width="896" height="896" rx="220" fill="url(#lbg)" />
      <path d="M120 512C180 512 180 430 240 430S300 594 360 594 420 430 480 430 540 594 600 594 660 430 720 430 780 594 840 594 880 512 904 512" fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="30" strokeLinecap="round" />
      <path d="M232 744L232 318 512 598 792 318 792 744" fill="none" stroke="url(#lm)" strokeWidth="118" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="512" cy="598" r="92" fill="url(#lbg)" />
      <circle cx="512" cy="598" r="52" fill="#fff" />
    </svg>
  )
}

const GearIcon = () => {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  )
}

const BackIcon = () => {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  )
}

const Chevron = ({up}: {up?: boolean}) => {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d={up ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
    </svg>
  )
}

const StepIcon = ({plus}: {plus?: boolean}) => {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d={plus ? "M5 12h14M12 5v14" : "M5 12h14"} />
    </svg>
  )
}

const SpeakerIcon = ({muted, level}: {muted: boolean; level: number}) => {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
      {muted ? (
        <path d="M16 9.5l5 5M21 9.5l-5 5" />
      ) : (
        <>
          {level > 0 && <path d="M15.5 9.5a3.5 3.5 0 0 1 0 5" />}
          {level > 0.5 && <path d="M18 7a7 7 0 0 1 0 10" />}
        </>
      )}
    </svg>
  )
}

const ScaleSlider = ({min, max, value, disabled, label, fill, muted, onChange, onDoubleClick, onWheel}: {
  min: number;
  max: number;
  value: number;
  disabled?: boolean;
  label: string;
  fill?: boolean;
  muted?: boolean;
  onChange: (v: number) => void;
  onDoubleClick?: () => void;
  onWheel?: (e: React.WheelEvent) => void;
}) => {
  const [drag, setDrag] = useState(false)
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  useEffect(() => {
    if (!drag) return
    const up = () => setDrag(false)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
    return () => {
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
    }
  }, [drag])
  const at = `calc(5px + (100% - 10px) * ${(value - min) / (max - min)})`
  return (
    <div className="range-wrap">
      <input
        type="range"
        className={"range" + (fill ? " fill" : "") + (muted ? " muted" : "")}
        min={min}
        max={max}
        step={1}
        value={value}
        disabled={disabled}
        aria-label={label}
        style={fill ? ({"--fill": at} as React.CSSProperties) : undefined}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerDown={() => setDrag(true)}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onFocus={(e) => setFocus(e.currentTarget.matches(":focus-visible"))}
        onBlur={() => setFocus(false)}
        onDoubleClick={onDoubleClick}
        onWheel={onWheel}
      />
      <div className="ticks" aria-hidden="true">
        {Array.from({length: 11}, (_, i) => (
          <span key={i} className={i % 5 === 0 ? "major" : ""} />
        ))}
      </div>
      {(drag || hover || focus) && !disabled && <span className="range-tip" style={{left: at}}>{value}</span>}
    </div>
  )
}

const PitchWave = ({semitone}: {semitone: number}) => {
  const W = 200, H = 56, MID = W / 2, Y = H / 2, A = 17, PAD = 8, CYCLES = 2.5
  const ratio = Math.pow(2, semitone / 12)
  const pts: string[] = []
  for (let x = PAD; x <= W - PAD; x += 2) {
    const left = x < MID
    const u = left ? (x - PAD) / (MID - PAD) : (x - MID) / (W - PAD - MID)
    const phase = left ? CYCLES * u : CYCLES * (1 + u * ratio)
    const amp = left ? A : A * (1 - 0.45 * u)
    const y = Y - amp * Math.sin(2 * Math.PI * phase)
    pts.push(`${pts.length ? "L" : "M"}${x} ${y.toFixed(1)}`)
  }
  return (
    <svg className="wave" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <line className="wave-div" x1={MID} y1={6} x2={MID} y2={H - 6} strokeDasharray="3 3" />
      <path className="wave-sig" d={pts.join(" ")} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const Switch = ({checked, onChange, label, hint, disabled}: {checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean}) => {
  return (
    <label className={"switch" + (disabled ? " disabled" : "")}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="track"><span className="thumb" /></span>
      <span className="switch-text">
        <span className="switch-label">{label}</span>
        {hint && <span className="muted small">{hint}</span>}
      </span>
    </label>
  )
}

type View = "main" | "settings"

const App = () => {
  const {lang, setLang, t, terr} = useI18n()
  const [view, setView] = useState<View>("main")
  const [config, setConfig] = useState<Config>(DEFAULT_CONFIG)
  const [status, setStatus] = useState<Status | null>(null)
  const [outputs, setOutputs] = useState<Output[]>([])
  const [outputsLoaded, setOutputsLoaded] = useState(false)
  const [selected, setSelected] = useState<string | null>(savedOutput)
  const [outdated, setOutdated] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [log, setLog] = useState<string>("")
  const [error, setError] = useState<unknown>(null)
  const [version, setVersion] = useState<string>("")
  const saveTimer = useRef<number | null>(null)
  const pendingSave = useRef<(() => Promise<void>) | null>(null)
  const appRef = useRef<HTMLDivElement>(null)
  const [vol, setVol] = useState<Volume | null>(null)
  const volHold = useRef(0)
  const volQueue = useRef(new Map<string, Record<string, unknown>>())
  const volSending = useRef(false)
  const [ready, setReady] = useState({args: false, config: false, status: false, volume: false})
  const shown = useRef(false)
  const markReady = useCallback((k: keyof typeof ready) => setReady((r) => (r[k] ? r : {...r, [k]: true})), [])

  const installed = outputs.filter((o) => o.installed)
  const target =
    outputs.find((o) => o.guid === selected) ??
    installed.find((o) => o.isDefault) ??
    installed[0] ??
    outputs.find((o) => o.isDefault) ??
    outputs[0]
  const guid = target?.guid ?? null

  useEffect(() => {
    getVersion().then(setVersion).catch(() => { })
  }, [])
  const viewRef = useRef<View>("main")
  viewRef.current = view

  const fitWindow = useCallback(async () => {
    const el = appRef.current
    if (!el || viewRef.current !== "main") return
    const h = Math.min(Math.ceil(el.getBoundingClientRect().height), MAX_H)
    const win = getCurrentWindow()
    const [size, sf] = await Promise.all([win.innerSize(), win.scaleFactor()])
    const logical = size.toLogical(sf)
    if (Math.abs(logical.height - h) > 2) await win.setSize(new LogicalSize(logical.width, h))
  }, [])

  useEffect(() => {
    const el = appRef.current
    if (!el) return
    let timer: number | null = null
    const ro = new ResizeObserver(() => {
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = null
        fitWindow().catch(() => { })
      }, 60)
    })
    ro.observe(el)
    fitWindow().catch(() => { })
    return () => {
      ro.disconnect()
      if (timer) window.clearTimeout(timer)
    }
  }, [fitWindow])

  useEffect(() => {
    if (shown.current || !outputsLoaded || !ready.args || !ready.config || !ready.status || !ready.volume) return
    shown.current = true
    fitWindow()
      .catch(() => { })
      .then(() => {
        const win = getCurrentWindow()
        return win.show().then(() => win.setFocus())
      })
      .catch(() => { })
  }, [outputsLoaded, ready, fitWindow])

  const refreshOutputs = useCallback(async () => {
    invoke<boolean>("apo_outdated").then(setOutdated).catch(() => { })
    try {
      setOutputs(await invoke<Output[]>("list_outputs"))
    } catch (e) {
      setError(e)
    } finally {
      setOutputsLoaded(true)
    }
  }, [])

  const flushSave = useCallback(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = null
    const save = pendingSave.current
    pendingSave.current = null
    return save ? save() : Promise.resolve()
  }, [])

  useEffect(() => {
    invoke<string[]>("launch_args")
      .then((a) => {
        if (a.includes("--settings")) setView("settings")
        const i = a.indexOf("--lang")
        if (i >= 0 && (a[i + 1] === "pt" || a[i + 1] === "en")) setLang(a[i + 1] as Lang)
      })
      .catch(() => { })
      .finally(() => markReady("args"))
    refreshOutputs()
  }, [refreshOutputs, setLang, markReady])

  useEffect(() => {
    if (!outputsLoaded) return
    let live = true
    flushSave()
      .then(() => invoke<Config>("get_config", {guid}))
      .then((c) => {if (live) setConfig(c)})
      .catch(() => { })
      .finally(() => markReady("config"))
    return () => {live = false}
  }, [guid, outputsLoaded, flushSave, markReady])

  useEffect(() => {
    if (!outputsLoaded) return
    let live = true
    const tick = () =>
      invoke<Status>("get_status", {guid})
        .then((s) => {if (live) setStatus(s)})
        .catch(() => { })
        .finally(() => markReady("status"))
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => {live = false; window.clearInterval(timer)}
  }, [guid, outputsLoaded, markReady])

  useEffect(() => {
    if (!outputsLoaded) return
    if (!guid) {
      setVol(null)
      markReady("volume")
      return
    }
    let live = true
    volHold.current = 0
    const tick = () =>
      invoke<Volume>("get_volume", {guid})
        .then((v) => {if (live && Date.now() >= volHold.current) setVol(v)})
        .catch(() => {if (live) setVol(null)})
        .finally(() => markReady("volume"))
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => {live = false; window.clearInterval(timer)}
  }, [guid, outputsLoaded, markReady])

  const sendVolume = (cmd: "set_volume" | "set_balance" | "set_mute", args: Record<string, unknown>) => {
    volHold.current = Date.now() + 1200
    volQueue.current.set(cmd, args)
    if (volSending.current) return
    volSending.current = true
    const pump = (): Promise<void> => {
      const next = volQueue.current.entries().next()
      if (next.done) {
        volSending.current = false
        return Promise.resolve()
      }
      const [c, a] = next.value
      volQueue.current.delete(c)
      return invoke(c, a).catch((e) => setError(e)).then(pump)
    }
    pump()
  }

  const level = vol?.level ?? 0
  const changeLevel = (l: number) => {
    if (!guid || !vol) return
    const v = Math.round(Math.max(0, Math.min(1, l)) * 100) / 100
    setVol({...vol, level: v, muted: false})
    sendVolume("set_volume", {guid, level: v})
  }
  const balance = Math.round((vol?.balance ?? 0) * 100)
  const changeBalance = (b: number) => {
    if (!guid || !vol) return
    const v = Math.max(-1, Math.min(1, b))
    setVol({...vol, balance: v})
    sendVolume("set_balance", {guid, balance: v})
  }
  const toggleMute = () => {
    if (!guid || !vol) return
    setVol({...vol, muted: !vol.muted})
    sendVolume("set_mute", {guid, muted: !vol.muted})
  }

  useEffect(() => {
    document.documentElement.lang = lang === "pt" ? "pt-BR" : "en"
  }, [lang])

  const selectOutput = (g: string) => {
    setSelected(g)
    try {
      localStorage.setItem(OUTPUT_KEY, g)
    } catch { }
  }

  const updateConfig = (patch: Partial<Config>) => {
    const next = {...config, ...patch}
    setConfig(next)
    const dest = guid
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    pendingSave.current = () => invoke("set_config", {guid: dest, config: next}).then(() => setError(null)).catch((e) => setError(e))
    saveTimer.current = window.setTimeout(flushSave, 120)
  }

  const runAction = async (cmd: "install_output" | "uninstall_output", out: Output) => {
    setBusy(out.guid)
    setLog("")
    setError(null)
    try {
      const r = await invoke<ActionResult>(cmd, {guid: out.guid, lang})
      setLog(r.log)
      if (!r.ok) setError(t("actionFailed", {code: r.code}))
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
      refreshOutputs()
    }
  }

  const setPitch = (p: number) => updateConfig({pitch: Math.max(-4, Math.min(4, p))})
  const onPitchKey = (e: React.KeyboardEvent) => {
    if (!config.enabled) return
    const step = {ArrowUp: 1, ArrowDown: -1, PageUp: 4, PageDown: -4}[e.key]
    const abs = {Home: -4, End: 4}[e.key]
    if (step === undefined && abs === undefined) return
    e.preventDefault()
    setPitch(abs !== undefined ? abs : config.pitch + (step ?? 0))
  }

  const needsUpdate = !!target?.installed && outdated
  const statusText = !outputsLoaded
    ? "…"
    : !target
      ? t("noOutputs")
      : !target.installed
        ? t("statusNotInstalled")
        : needsUpdate
          ? t("apoOutdated")
          : !status
            ? "…"
            : !status.present
              ? t("statusNotLoaded")
              : status.locked
                ? t("statusProcessing", {rate: (status.rate / 1000).toLocaleString(lang === "pt" ? "pt-BR" : "en", {maximumFractionDigits: 1}), channels: status.channels})
                : t("statusIdle", {time: status.time})
  const statusOk = !!target?.installed && !needsUpdate && !!status?.locked
  const actionLabel = !target
    ? null
    : !target.installed
      ? busy === target.guid ? t("installing") : t("install")
      : needsUpdate
        ? busy === target.guid ? t("updating") : t("update")
        : null

  const errorText = error === null ? "" : typeof error === "string" ? error : terr(error)

  return (
    <div className="app" ref={appRef}>
      <header>
        <Logo />
        <div className="head-text">
          <h1>Musix</h1>
          <p className="muted">{t("subtitle")}</p>
        </div>
        {view === "main" ? (
          <button type="button" className="icon-btn" title={t("settings")} aria-label={t("settings")} onClick={() => {setView("settings"); refreshOutputs()}}>
            <GearIcon />
          </button>
        ) : (
          <button type="button" className="icon-btn" title={t("back")} aria-label={t("back")} onClick={() => setView("main")}>
            <BackIcon />
          </button>
        )}
      </header>

      {view === "main" && (
        <>
          {outputs.length > 0 && (
            <section className="card out-card">
              <div className="lang-row">
                <label className="switch-label" htmlFor="out-select">{t("output")}</label>
                <select id="out-select" className="select out-select" value={guid ?? ""} onChange={(e) => selectOutput(e.target.value)}>
                  {outputs.map((o) => (
                    <option key={o.guid} value={o.guid}>{o.name}</option>
                  ))}
                </select>
              </div>
            </section>
          )}

          <section className="card effect-card">
            <div className="effect-main">
              <h2>{t("effect")}</h2>
              <div className="controls">
                <Switch label={t("enabled")} checked={config.enabled} onChange={(v) => updateConfig({enabled: v})} />
                <Switch label={t("voiceCancel")} checked={config.voiceCancel} disabled={!config.enabled} onChange={(v) => updateConfig({voiceCancel: v})} />
                <div className={"pitch" + (config.enabled ? "" : " disabled")}>
                  <span className="switch-text">
                    <span className="switch-label">{t("pitch")}</span>
                    <span className="muted small">{t("pitchHint")}</span>
                  </span>
                  <div className="pitch-ctl">
                    <PitchWave semitone={config.pitch} />
                    <div
                      className="spin"
                      role="spinbutton"
                      tabIndex={config.enabled ? 0 : -1}
                      aria-label={t("pitch")}
                      aria-valuemin={-4}
                      aria-valuemax={4}
                      aria-valuenow={config.pitch}
                      aria-valuetext={t("pitchValue", {n: config.pitch})}
                      aria-disabled={!config.enabled}
                      onKeyDown={onPitchKey}
                      onWheel={(e) => {if (config.enabled && e.deltaY !== 0) setPitch(config.pitch + (e.deltaY < 0 ? 1 : -1))}}
                    >
                      <span className="spin-text">{t("pitchValue", {n: config.pitch})}</span>
                      <span className="spin-arrows">
                        <button type="button" className="spin-btn" tabIndex={-1} aria-label={t("pitchUp")} disabled={!config.enabled || config.pitch >= 4} onClick={() => setPitch(config.pitch + 1)}><Chevron up /></button>
                        <button type="button" className="spin-btn" tabIndex={-1} aria-label={t("pitchDown")} disabled={!config.enabled || config.pitch <= -4} onClick={() => setPitch(config.pitch - 1)}><Chevron /></button>
                      </span>
                    </div>
                  </div>
                </div>
                <Switch label={t("order")} hint={t("orderHint")} checked={config.order === 1} disabled={!config.enabled} onChange={(v) => updateConfig({order: v ? 1 : 0})} />
              </div>
            </div>
            <div className="volume-panel">
              <h2>{t("volume")}</h2>
              <div className="vol-grid">
                <button type="button" className="vol-btn" disabled={!vol || level <= 0} aria-label={t("volumeDown")} onClick={() => changeLevel(level - 0.02)}><StepIcon /></button>
                <ScaleSlider
                  min={0}
                  max={100}
                  value={Math.round(level * 100)}
                  fill
                  muted={!!vol?.muted}
                  disabled={!vol}
                  label={t("volume")}
                  onChange={(v) => changeLevel(v / 100)}
                  onWheel={(e) => {if (e.deltaY !== 0) changeLevel(level + (e.deltaY < 0 ? 0.02 : -0.02))}}
                />
                <button type="button" className="vol-btn" disabled={!vol || level >= 1} aria-label={t("volumeUp")} onClick={() => changeLevel(level + 0.02)}><StepIcon plus /></button>
                <button type="button" className={"vol-btn mute" + (vol?.muted ? " on" : "")} disabled={!vol} aria-label={vol?.muted ? t("unmute") : t("mute")} aria-pressed={!!vol?.muted} onClick={toggleMute}>
                  <SpeakerIcon muted={!!vol?.muted} level={level} />
                </button>
                <span className="vol-mark">L</span>
                <ScaleSlider
                  min={-100}
                  max={100}
                  value={balance}
                  disabled={!vol || vol.channels < 2}
                  label={t("balance")}
                  onChange={(v) => changeBalance(v / 100)}
                  onDoubleClick={() => changeBalance(0)}
                />
                <span className="vol-mark">R</span>
                <span />
              </div>
            </div>
          </section>

          <section className="card status-card">
            <div className="status-row">
              <p className={"status-line" + (statusOk ? " ok" : "")}>
                <span className="dot" />
                <span className="status-text">{statusText}</span>
              </p>
              {target && actionLabel && (
                <button type="button" className="small-btn" disabled={busy !== null} onClick={() => runAction("install_output", target)}>
                  {actionLabel}
                </button>
              )}
            </div>
            {errorText && <p className="error">{errorText}</p>}
          </section>
        </>
      )}

      {view === "settings" && (
        <>
          <section className="card slim">
            <div className="lang-row">
              <label className="switch-label" htmlFor="lang-select">{t("language")}</label>
              <select id="lang-select" className="select" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
                {LANGS.map((l) => (
                  <option key={l.id} value={l.id}>{l.label}</option>
                ))}
              </select>
            </div>
            <div className="lang-row version-row">
              <span className="switch-label">{t("version")}</span>
              <span className="muted">{version ? `v${version}` : "…"}</span>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>{t("outputs")}</h2>
              <button type="button" className="ghost" onClick={refreshOutputs} disabled={busy !== null}>{t("refresh")}</button>
            </div>
            <ul className="outputs">
              {outputs.map((o) => (
                <li key={o.id} className={o.installed ? "installed" : ""}>
                  <div className="out-info">
                    <div className="out-name">
                      {o.name}
                      {o.isDefault && <span className="badge default">{t("default")}</span>}
                      {o.installed && <span className="badge on">{t("installedBadge")}</span>}
                    </div>
                    <div className="muted small">{o.iface}</div>
                  </div>
                  {o.installed ? (
                    <button type="button" className="danger" disabled={busy !== null} onClick={() => runAction("uninstall_output", o)}>
                      {busy === o.guid ? t("removing") : t("uninstall")}
                    </button>
                  ) : (
                    <button type="button" disabled={busy !== null} onClick={() => runAction("install_output", o)}>
                      {busy === o.guid ? t("installing") : t("install")}
                    </button>
                  )}
                </li>
              ))}
              {outputs.length === 0 && <li className="muted">{t("noOutputs")}</li>}
            </ul>
            <p className="muted small">{t("outputsHelp")}</p>
            {errorText && <p className="error">{errorText}</p>}
            {log && (
              <details open>
                <summary>{t("lastActionLog")}</summary>
                <pre>{log}</pre>
              </details>
            )}
          </section>
        </>
      )}
    </div>
  )
}

export default App
