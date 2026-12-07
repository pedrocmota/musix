const blockedKeys = new Set(["F3", "F5", "F7", "F12", "BrowserBack", "BrowserForward", "BrowserRefresh", "BrowserSearch"])
const blockedCtrl = new Set(["r", "p", "f", "g", "s", "u", "j", "h", "o"])
const blockedCtrlShift = new Set(["r", "i", "j", "c"])

window.addEventListener("contextmenu", (e) => e.preventDefault(), true)

window.addEventListener(
  "keydown",
  (e) => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
    const ctrl = e.ctrlKey || e.metaKey
    if (
      blockedKeys.has(k) ||
      (ctrl && (e.shiftKey ? blockedCtrlShift : blockedCtrl).has(k)) ||
      (e.altKey && (k === "ArrowLeft" || k === "ArrowRight"))
    ) {
      e.preventDefault()
    }
  },
  true,
)

window.addEventListener(
  "mouseup",
  (e) => {
    if (e.button === 3 || e.button === 4) e.preventDefault()
  },
  true,
)
