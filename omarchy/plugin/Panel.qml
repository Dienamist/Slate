import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// The Slate popup:
// - today's SIGNAL: click an item to mark it done, click again to undo. The row
//   changes at once and says SAVING… until the notes repo has it, then DONE 14:05.
// - the gate when SIGNAL is not set yet (three fields, or skip with a reason).
// - CAPTURE TO INBOX: Enter sends; SENT TODAY lists what is in today's inbox
//   file in the notes repo, so a line there is proof it landed.
// - MY DAY: tap to expand everything due today and anything overdue.
// It is a thin view: every read and write goes through bin/slate. See README.md.
Panel {
  id: root
  moduleName: "dienamist.slate"
  ipcTarget: "dienamist.slate"
  manageIpc: false

  property var anchorItem: null
  property var hostWidget: null
  readonly property var barIdentity: hostWidget || root

  // The helper next to this file. Qt hands back a file:// URL.
  readonly property string helper: decodeURIComponent(String(Qt.resolvedUrl("bin/slate")).replace(/^file:\/\//, ""))

  // Last good `slate tick` answer, kept on failure so the bar never blanks.
  property var info: ({ bar: "SIGNAL ·", items: [], deadlines: [], day: [], inbox: [] })
  property string message: ""
  // Writes waiting to run, one at a time: { args, kind, key }.
  property var queue: []
  property var current: null
  // Item id → { done, state: "saving" | "failed" }: what a click changed before the repo confirms it.
  property var overrides: ({})
  // Captures sent from here this session: { sid, text, state: "sending" | "failed" }.
  property var sends: []
  property int sendSeq: 0
  property bool dayOpen: false

  // Sync dot after the squares: ● synced, ○ waiting (offline or a write in
  // flight), × the last write or read failed.
  readonly property bool pending: actionProc.running || root.queue.length > 0 || root.info.offline === true
  readonly property string syncDot: root.message !== "" && !root.info.offline ? "×" : (root.pending ? "○" : "●")
  readonly property string label: (barSquares() || "SIGNAL ·") + (root.needsSetup ? "" : " " + root.syncDot)
  readonly property bool alarm: info.gate === true || info.late === true
  readonly property bool needsSetup: info.setup === true
  readonly property bool gateOpen: !needsSetup && info.gate === true
  readonly property color fg: root.bar ? root.bar.foreground : Commons.Color.foreground
  readonly property color dim: Qt.darker(fg, 1.4)
  readonly property color faint: Qt.darker(fg, 2.0)
  readonly property color paper: Commons.Color.popups.background
  // Red is for SIGNAL only (the heading and the bar when it needs you).
  readonly property color red: Commons.Color.urgent
  readonly property string family: root.bar ? root.bar.fontFamily : Style.font.family
  readonly property var dayItems: info.day || []
  readonly property int overdueCount: dayItems.filter(function(d) { return d.overdue }).length

  function open() { openFromHotkey() }

  function openFromHotkey() {
    root.controller.show()
    root.refresh()
    Qt.callLater(root.focusDefault)
  }

  function close() { root.controller.hide() }

  function toggle() {
    if (root.opened) root.close()
    else root.openFromHotkey()
  }

  function switchPanel(direction) {
    if (root.bar && typeof root.bar.switchPanelFrom === "function")
      return root.bar.switchPanelFrom(root.barIdentity, direction)
    return false
  }

  function focusDefault() {
    var c = panel.loadedContent
    if (!c) return
    if (root.gateOpen) c.firstField.forceActiveFocus()
    else c.captureField.forceActiveFocus()
  }

  function refresh() {
    if (!tickProc.running) tickProc.running = true
  }

  // ---- what an item shows: the click wins until the repo agrees.
  function isDone(item) {
    var o = root.overrides[item.id]
    return o && o.state === "saving" ? o.done : item.done === true
  }

  function itemState(item) {
    var o = root.overrides[item.id]
    if (o && o.state === "saving") return "SAVING…"
    if (o && o.state === "failed") return "NOT SAVED"
    if (item.done && item.doneAt) return "DONE " + item.doneAt
    if (item.done) return "DONE"
    return ""
  }

  function barSquares() {
    var items = root.info.items || []
    if (!items.length || root.info.gate || root.info.status === "skipped") return root.info.bar || ""
    return "SIGNAL " + items.map(function(it) { return root.isDone(it) ? "■" : "□" }).join("")
  }

  function setOverride(id, value) {
    var next = Object.assign({}, root.overrides)
    if (value === null) delete next[id]
    else next[id] = value
    root.overrides = next
  }

  function toggleItem(item) {
    var target = !root.isDone(item)
    root.setOverride(item.id, { done: target, state: "saving" })
    root.run(["done", item.id], "done", item.id)
  }

  // ---- captures
  function sendCapture(text) {
    var t = String(text || "").trim()
    if (t === "") return
    root.sendSeq += 1
    var sid = "c" + root.sendSeq
    root.sends = root.sends.concat([{ sid: sid, text: t, state: "sending" }])
    root.run(["capture", t], "capture", sid)
  }

  function retrySend(sid) {
    var s = root.sends.filter(function(x) { return x.sid === sid })[0]
    if (!s) return
    root.sends = root.sends.filter(function(x) { return x.sid !== sid })
    root.sendCapture(s.text)
  }

  function setSendState(sid, state) {
    root.sends = root.sends
      .map(function(x) { return x.sid === sid ? { sid: x.sid, text: x.text, state: state } : x })
      .filter(function(x) { return x.state !== "saved" })
  }

  // SENT TODAY: in-flight and failed sends first, then the newest lines of today's inbox file.
  readonly property var sentRows: {
    var rows = root.sends.slice().reverse().map(function(s) {
      return { key: s.sid, time: "", text: s.text, state: s.state }
    })
    var landed = (root.info.inbox || []).slice().reverse().map(function(e, i) {
      return { key: "i" + i, time: e.time, text: (e.kind === "voice" ? "🎙 " : "") + e.text, state: "saved", sorted: e.sorted }
    })
    return rows.concat(landed).slice(0, 6)
  }

  // ---- writes run one at a time, then the panel re-reads.
  function run(args, kind, key) {
    root.queue = root.queue.concat([{ args: args, kind: kind || "", key: key || "" }])
    root.pump()
  }

  function pump() {
    if (actionProc.running || root.queue.length === 0) return
    root.current = root.queue[0]
    root.queue = root.queue.slice(1)
    actionProc.command = [root.helper].concat(root.current.args)
    actionProc.running = true
  }

  function finished(job, ok, reply) {
    if (!job) return
    if (job.kind === "done") {
      if (ok) root.setOverride(job.key, null)
      else {
        root.setOverride(job.key, { done: false, state: "failed" })
        failedTimer.restart()
      }
    } else if (job.kind === "capture") {
      root.setSendState(job.key, ok ? "saved" : "failed")
      if (ok && reply.time) {
        // Show it as landed right away; the next tick reads it back from the repo.
        var inbox = (root.info.inbox || []).concat([{ time: reply.time, kind: "text", text: reply.text, sorted: false }])
        root.info = Object.assign({}, root.info, { inbox: inbox })
      }
    }
  }

  function openWebApp() { Util.execArgv([root.helper, "open"]) }

  function openSetup() {
    root.close()
    Util.execArgv(["omarchy-launch-floating-terminal-with-presentation", "'" + root.helper.replace(/'/g, "'\\''") + "' setup"])
  }

  function setSignal(a, b, c) {
    var items = [a, b, c].map(function(s) { return String(s || "").trim() }).filter(function(s) { return s !== "" })
    if (items.length === 0) return false
    root.run(["set"].concat(items), "set", "")
    return true
  }

  Process {
    id: tickProc
    command: [root.helper, "tick"]
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        var raw = String(text || "").trim()
        if (!raw) return
        try {
          var next = JSON.parse(raw)
          // Offline or a GitHub hiccup: keep showing what we had.
          if (next.setup || (next.items && (next.ok || next.offline || next.date))) root.info = next
          if (!actionProc.running && root.queue.length === 0)
            root.message = next.offline ? "Offline. Showing the last copy." : (next.error || "")
          if (next.summon && !root.opened) root.openFromHotkey()
        } catch (e) {
          root.message = "Slate helper sent something unreadable."
        }
      }
    }
  }

  Process {
    id: actionProc
    stdout: StdioCollector {
      id: actionOut
      waitForEnd: true
    }
    onExited: function(exitCode) {
      var reply = {}
      try { reply = JSON.parse(String(actionOut.text || "").trim() || "{}") } catch (e) {}
      var ok = exitCode === 0 && reply.ok !== false
      root.message = ok ? "" : (reply.error || "That did not save. Try again.")
      root.finished(root.current, ok, reply)
      root.current = null
      if (root.queue.length > 0) root.pump()
      else root.refresh()
    }
  }

  // A failed tick shows NOT SAVED for a few seconds, then the row goes back to what the repo has.
  Timer {
    id: failedTimer
    interval: 4000
    onTriggered: {
      var next = {}
      for (var id in root.overrides) if (root.overrides[id].state !== "failed") next[id] = root.overrides[id]
      root.overrides = next
    }
  }

  // The helper is cheap when nothing changed (GitHub answers 304), so once a
  // minute is fine; it also decides when to nag and when to self-update.
  Timer {
    interval: 60 * 1000
    running: true
    repeat: true
    triggeredOnStart: true
    onTriggered: root.refresh()
  }

  ShellIpc {
    target: root.ipcTarget

    function open(): void { root.openFromHotkey() }
    function close(): void { root.close() }
    function show(): void { root.openFromHotkey() }
    function hide(): void { root.close() }
    function toggle(): void { root.toggle() }
    function refresh(): void { root.refresh() }
  }

  // Section heading in the panel's own small caps style.
  component SectionLabel: Text {
    textFormat: Text.PlainText
    color: root.dim
    font.family: root.family
    font.pixelSize: Style.font.bodySmall
    font.bold: true
    font.letterSpacing: 1
  }

  KeyboardPanel {
    id: panel
    anchorItem: root.anchorItem
    owner: root.barIdentity
    bar: root.bar
    open: root.opened
    centerOnBar: false
    focusTarget: panel.loadedContent
    contentWidth: panel.fittedContentWidth(Style.space(440))
    contentHeight: panel.fittedContentHeight(panel.loadedContentHeight)

    content: PanelKeyCatcher {
      id: keys
      property alias captureField: captureField
      property alias firstField: field1
      implicitHeight: column.implicitHeight
      anchors.fill: parent
      // Typing goes to whichever field has focus.
      blocked: captureField.activeFocus || field1.activeFocus || field2.activeFocus || field3.activeFocus || skipField.activeFocus
      onCloseRequested: root.close()
      onTabRequested: function(direction) { root.switchPanel(direction) }

      Flickable {
        id: scroller
        anchors.fill: parent
        contentWidth: width
        contentHeight: column.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        interactive: contentHeight > height

        Column {
          id: column
          width: scroller.width
          spacing: Style.space(12)

          // ---- Heading: SIGNAL and the date.
          Item {
            width: parent.width
            height: Math.max(title.implicitHeight, dateText.implicitHeight)

            Text {
              id: title
              anchors.left: parent.left
              anchors.leftMargin: Style.space(4)
              textFormat: Text.PlainText
              text: root.gateOpen ? "SET SIGNAL" : "SIGNAL"
              color: root.alarm ? root.red : root.fg
              font.family: root.family
              font.pixelSize: Style.font.heading
              font.bold: true
              font.letterSpacing: 1
            }

            Text {
              id: dateText
              anchors.right: parent.right
              anchors.rightMargin: Style.space(4)
              anchors.baseline: title.baseline
              textFormat: Text.PlainText
              text: (root.info.heading || "").toUpperCase()
              color: root.dim
              font.family: root.family
              font.pixelSize: Style.font.bodySmall
              font.letterSpacing: 1
            }
          }

          // ---- Not connected yet.
          Column {
            visible: root.needsSetup
            width: parent.width
            spacing: Style.space(8)

            Text {
              width: parent.width
              wrapMode: Text.Wrap
              textFormat: Text.PlainText
              text: "Slate is not connected to your notes yet."
              color: root.fg
              font.family: root.family
              font.pixelSize: Style.font.body
            }

            Button {
              text: "Connect (opens a terminal)"
              bordered: true
              foreground: root.fg
              fontFamily: root.family
              onClicked: root.openSetup()
            }
          }

          // ---- Today's three: click to mark done, click again to undo.
          Column {
            visible: !root.needsSetup && !root.gateOpen
            width: parent.width
            spacing: Style.space(4)

            Repeater {
              model: root.info.items || []

              Rectangle {
                id: itemRow
                required property var modelData
                readonly property bool done: root.isDone(modelData)
                readonly property string rowState: root.itemState(modelData)
                width: parent.width
                height: Math.max(Style.space(44), itemText.implicitHeight + Style.space(16))
                radius: Style.space(6)
                color: rowHover.hovered ? Qt.rgba(root.fg.r, root.fg.g, root.fg.b, 0.08) : "transparent"

                HoverHandler { id: rowHover; cursorShape: Qt.PointingHandCursor }
                TapHandler { onTapped: root.toggleItem(itemRow.modelData) }

                // The box: empty = open, filled with a tick = done.
                Rectangle {
                  id: box
                  anchors.left: parent.left
                  anchors.leftMargin: Style.space(6)
                  anchors.verticalCenter: parent.verticalCenter
                  width: Style.space(22)
                  height: width
                  radius: Style.space(4)
                  border.width: Math.max(2, Style.space(2))
                  border.color: root.fg
                  color: itemRow.done ? root.fg : "transparent"

                  Text {
                    anchors.centerIn: parent
                    visible: itemRow.done
                    textFormat: Text.PlainText
                    text: "✓"
                    color: root.paper
                    font.family: root.family
                    font.pixelSize: Style.font.title
                    font.bold: true
                  }
                }

                Text {
                  id: itemText
                  anchors.left: box.right
                  anchors.leftMargin: Style.space(12)
                  anchors.right: stateText.left
                  anchors.rightMargin: Style.space(8)
                  anchors.verticalCenter: parent.verticalCenter
                  wrapMode: Text.Wrap
                  maximumLineCount: 3
                  elide: Text.ElideRight
                  textFormat: Text.PlainText
                  text: itemRow.modelData.text
                  color: itemRow.done ? root.dim : root.fg
                  font.family: root.family
                  font.pixelSize: Style.font.title
                  font.strikeout: itemRow.done
                }

                Text {
                  id: stateText
                  anchors.right: parent.right
                  anchors.rightMargin: Style.space(6)
                  anchors.verticalCenter: parent.verticalCenter
                  textFormat: Text.PlainText
                  text: itemRow.rowState
                  color: itemRow.rowState === "NOT SAVED" ? root.fg : root.dim
                  font.family: root.family
                  font.pixelSize: Style.font.caption
                  font.bold: true
                  font.letterSpacing: 1
                }
              }
            }

            Text {
              visible: (root.info.items || []).length > 0
              width: parent.width
              leftPadding: Style.space(6)
              textFormat: Text.PlainText
              text: "Click an item to mark it done. Click again to undo."
              color: root.faint
              font.family: root.family
              font.pixelSize: Style.font.caption
            }

            Text {
              visible: root.info.status === "skipped"
              width: parent.width
              wrapMode: Text.Wrap
              textFormat: Text.PlainText
              text: "Skipped today."
              color: root.dim
              font.family: root.family
              font.pixelSize: Style.font.body
            }
          }

          // ---- The gate: three things that move the needle, or a reason to skip.
          Column {
            visible: root.gateOpen
            width: parent.width
            spacing: Style.space(6)

            TextField {
              id: field1
              width: parent.width
              placeholderText: "1  The thing that moves the needle"
              foreground: root.fg
              font.family: root.family
              onAccepted: field2.forceActiveFocus()
            }
            TextField {
              id: field2
              width: parent.width
              placeholderText: "2"
              foreground: root.fg
              font.family: root.family
              onAccepted: field3.forceActiveFocus()
            }
            TextField {
              id: field3
              width: parent.width
              placeholderText: "3"
              foreground: root.fg
              font.family: root.family
              onAccepted: setButton.clicked()
            }

            Button {
              id: setButton
              text: "SET SIGNAL"
              bordered: true
              foreground: root.fg
              fontFamily: root.family
              onClicked: {
                if (root.setSignal(field1.text, field2.text, field3.text)) {
                  field1.text = ""; field2.text = ""; field3.text = ""
                }
              }
            }

            TextField {
              id: skipField
              width: parent.width
              placeholderText: "Or skip today: reason, then Enter"
              foreground: root.fg
              font.family: root.family
              onAccepted: {
                var reason = text.trim()
                if (reason === "") return
                root.run(["skip", reason], "skip", "")
                text = ""
              }
            }
          }

          PanelSeparator { width: parent.width; visible: !root.needsSetup }

          // ---- MY DAY: tap to see everything due today and anything overdue.
          Column {
            visible: !root.needsSetup
            width: parent.width
            spacing: Style.space(4)

            Rectangle {
              width: parent.width
              height: Style.space(36)
              radius: Style.space(6)
              color: dayHover.hovered ? Qt.rgba(root.fg.r, root.fg.g, root.fg.b, 0.08) : "transparent"

              HoverHandler { id: dayHover; cursorShape: Qt.PointingHandCursor }
              TapHandler { onTapped: root.dayOpen = !root.dayOpen }

              Text {
                anchors.left: parent.left
                anchors.leftMargin: Style.space(6)
                anchors.verticalCenter: parent.verticalCenter
                textFormat: Text.PlainText
                text: (root.dayOpen ? "▾  " : "▸  ") + "MY DAY"
                color: root.fg
                font.family: root.family
                font.pixelSize: Style.font.title
                font.bold: true
                font.letterSpacing: 1
              }

              Text {
                anchors.right: parent.right
                anchors.rightMargin: Style.space(6)
                anchors.verticalCenter: parent.verticalCenter
                textFormat: Text.PlainText
                text: root.dayItems.length === 0
                  ? "NOTHING DUE"
                  : (root.dayItems.length - root.overdueCount) + " DUE" + (root.overdueCount ? " · " + root.overdueCount + " OVERDUE" : "")
                color: root.dim
                font.family: root.family
                font.pixelSize: Style.font.caption
                font.bold: true
                font.letterSpacing: 1
              }
            }

            Repeater {
              model: root.dayOpen ? root.dayItems : []

              Item {
                required property var modelData
                width: parent.width
                height: Math.max(dayTitle.implicitHeight, Style.space(28))

                Text {
                  id: dayWhen
                  anchors.left: parent.left
                  anchors.leftMargin: Style.space(6)
                  anchors.verticalCenter: parent.verticalCenter
                  width: Style.space(96)
                  textFormat: Text.PlainText
                  text: String(modelData.label || "").toUpperCase()
                  color: modelData.overdue ? root.fg : root.dim
                  font.family: root.family
                  font.pixelSize: Style.font.bodySmall
                  font.bold: true
                }

                Text {
                  id: dayTitle
                  anchors.left: dayWhen.right
                  anchors.leftMargin: Style.space(8)
                  anchors.right: dayKind.left
                  anchors.rightMargin: Style.space(8)
                  anchors.verticalCenter: parent.verticalCenter
                  wrapMode: Text.Wrap
                  textFormat: Text.PlainText
                  text: modelData.title + (modelData.overdue ? "  — OVERDUE" : "")
                  color: root.fg
                  font.family: root.family
                  font.pixelSize: Style.font.body
                  font.bold: modelData.overdue === true
                }

                Text {
                  id: dayKind
                  anchors.right: parent.right
                  anchors.rightMargin: Style.space(6)
                  anchors.verticalCenter: parent.verticalCenter
                  textFormat: Text.PlainText
                  text: modelData.kind === "deadline" ? "DEADLINE" : "TASK"
                  color: root.faint
                  font.family: root.family
                  font.pixelSize: Style.font.caption
                  font.letterSpacing: 1
                }
              }
            }

            SectionLabel {
              visible: root.dayOpen && (root.info.next || []).length > 0
              leftPadding: Style.space(6)
              topPadding: Style.space(6)
              text: "COMING UP"
            }

            Repeater {
              model: root.dayOpen ? (root.info.next || []) : []

              Item {
                required property var modelData
                width: parent.width
                height: Math.max(nextTitle.implicitHeight, Style.space(26))

                Text {
                  id: nextWhen
                  anchors.left: parent.left
                  anchors.leftMargin: Style.space(6)
                  anchors.verticalCenter: parent.verticalCenter
                  width: Style.space(96)
                  textFormat: Text.PlainText
                  text: String(modelData.label || modelData.due || "").toUpperCase()
                  color: root.dim
                  font.family: root.family
                  font.pixelSize: Style.font.bodySmall
                }

                Text {
                  id: nextTitle
                  anchors.left: nextWhen.right
                  anchors.leftMargin: Style.space(8)
                  anchors.right: parent.right
                  anchors.rightMargin: Style.space(6)
                  anchors.verticalCenter: parent.verticalCenter
                  elide: Text.ElideRight
                  textFormat: Text.PlainText
                  text: modelData.title
                  color: root.dim
                  font.family: root.family
                  font.pixelSize: Style.font.body
                }
              }
            }

            Text {
              visible: root.dayOpen && root.dayItems.length === 0
              leftPadding: Style.space(6)
              textFormat: Text.PlainText
              text: "Nothing due today. Open Slate for the whole week."
              color: root.dim
              font.family: root.family
              font.pixelSize: Style.font.body
            }
          }

          PanelSeparator { width: parent.width; visible: !root.needsSetup }

          // ---- CAPTURE TO INBOX: Enter sends; SENT TODAY shows what landed in the repo.
          Column {
            visible: !root.needsSetup
            width: parent.width
            spacing: Style.space(6)

            Item {
              width: parent.width
              height: captureLabel.implicitHeight

              Text {
                id: captureLabel
                anchors.left: parent.left
                anchors.leftMargin: Style.space(4)
                textFormat: Text.PlainText
                text: "CAPTURE TO INBOX"
                color: root.fg
                font.family: root.family
                font.pixelSize: Style.font.title
                font.bold: true
                font.letterSpacing: 1
              }

              Text {
                anchors.right: parent.right
                anchors.rightMargin: Style.space(4)
                anchors.baseline: captureLabel.baseline
                textFormat: Text.PlainText
                text: "ENTER TO SEND"
                color: root.dim
                font.family: root.family
                font.pixelSize: Style.font.caption
                font.bold: true
                font.letterSpacing: 1
              }
            }

            TextField {
              id: captureField
              width: parent.width
              placeholderText: "Type a thought, a task, anything"
              foreground: root.fg
              font.family: root.family
              font.pixelSize: Style.font.title
              Keys.onEscapePressed: root.close()
              onAccepted: {
                root.sendCapture(text)
                text = ""
              }
            }

            SectionLabel {
              visible: root.sentRows.length > 0
              leftPadding: Style.space(4)
              topPadding: Style.space(4)
              text: "SENT TODAY"
            }

            Repeater {
              model: root.sentRows

              Item {
                required property var modelData
                width: parent.width
                height: Math.max(sentText.implicitHeight, Style.space(24))

                TapHandler {
                  enabled: modelData.state === "failed"
                  onTapped: root.retrySend(modelData.key)
                }

                Text {
                  id: sentMark
                  anchors.left: parent.left
                  anchors.leftMargin: Style.space(4)
                  anchors.verticalCenter: parent.verticalCenter
                  width: Style.space(20)
                  textFormat: Text.PlainText
                  text: modelData.state === "saved" ? "✓" : (modelData.state === "failed" ? "×" : "…")
                  color: modelData.state === "saved" ? root.dim : root.fg
                  font.family: root.family
                  font.pixelSize: Style.font.body
                  font.bold: true
                }

                Text {
                  id: sentTime
                  anchors.left: sentMark.right
                  anchors.verticalCenter: parent.verticalCenter
                  width: Style.space(48)
                  textFormat: Text.PlainText
                  text: modelData.time
                  color: root.dim
                  font.family: root.family
                  font.pixelSize: Style.font.bodySmall
                }

                Text {
                  id: sentText
                  anchors.left: sentTime.right
                  anchors.right: sentState.left
                  anchors.rightMargin: Style.space(8)
                  anchors.verticalCenter: parent.verticalCenter
                  elide: Text.ElideRight
                  textFormat: Text.PlainText
                  text: modelData.text
                  color: modelData.state === "saved" ? root.dim : root.fg
                  font.family: root.family
                  font.pixelSize: Style.font.body
                }

                Text {
                  id: sentState
                  anchors.right: parent.right
                  anchors.rightMargin: Style.space(4)
                  anchors.verticalCenter: parent.verticalCenter
                  textFormat: Text.PlainText
                  text: modelData.state === "sending" ? "SENDING…"
                    : modelData.state === "failed" ? "NOT SAVED · TAP TO RETRY"
                    : (modelData.sorted ? "SORTED" : "IN INBOX")
                  color: modelData.state === "failed" ? root.fg : root.faint
                  font.family: root.family
                  font.pixelSize: Style.font.caption
                  font.bold: modelData.state !== "saved"
                  font.letterSpacing: 1
                }
              }
            }
          }

          // ---- Status line and the way out to the full app.
          Item {
            width: parent.width
            height: openButton.implicitHeight

            Text {
              anchors.left: parent.left
              anchors.leftMargin: Style.space(4)
              anchors.right: openButton.left
              anchors.rightMargin: Style.space(8)
              anchors.verticalCenter: parent.verticalCenter
              elide: Text.ElideRight
              textFormat: Text.PlainText
              text: root.message || (root.info.version ? "slate " + root.info.version : "")
              color: root.message ? root.fg : root.dim
              font.family: root.family
              font.pixelSize: Style.font.caption
              font.bold: root.message !== ""
            }

            Button {
              id: openButton
              anchors.right: parent.right
              text: "OPEN SLATE"
              bordered: true
              foreground: root.fg
              fontFamily: root.family
              onClicked: { root.close(); root.openWebApp() }
            }
          }
        }
      }
    }
  }
}
