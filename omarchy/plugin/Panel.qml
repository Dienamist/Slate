import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// The Slate popup: today's SIGNAL (click an item to mark it done), the gate
// when SIGNAL is not set yet, a capture line to the inbox, and the next
// deadlines. It is a thin view: every read and write goes through bin/slate,
// which talks to the notes repo, keeps the cache, sends the nags and keeps
// this plugin up to date. See README.md.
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
  property var info: ({ bar: "SIGNAL ·", items: [], deadlines: [] })
  property string message: ""
  property var queue: []
  property string pendingFocus: ""

  // Sync dot after the squares: ● synced, ○ waiting (offline or a write in
  // flight), × the last write or read failed.
  readonly property bool pending: actionProc.running || root.queue.length > 0 || root.info.offline === true
  readonly property string syncDot: root.message !== "" && !root.info.offline ? "×" : (root.pending ? "○" : "●")
  readonly property string label: (info.bar || "SIGNAL ·") + (root.needsSetup ? "" : " " + root.syncDot)
  readonly property bool alarm: info.gate === true || info.late === true
  readonly property bool needsSetup: info.setup === true
  readonly property bool gateOpen: !needsSetup && info.gate === true
  readonly property color fg: root.bar ? root.bar.foreground : Commons.Color.foreground
  readonly property color dim: Qt.darker(fg, 1.4)
  readonly property color red: Commons.Color.urgent
  readonly property string family: root.bar ? root.bar.fontFamily : Style.font.family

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

  // Writes run one at a time, then the panel re-reads.
  function run(args) {
    root.queue = root.queue.concat([args])
    root.pump()
  }

  function pump() {
    if (actionProc.running || root.queue.length === 0) return
    actionProc.command = [root.helper].concat(root.queue[0])
    root.queue = root.queue.slice(1)
    actionProc.running = true
  }

  function openWebApp() { Util.execArgv([root.helper, "open"]) }

  function openSetup() {
    root.close()
    Util.execArgv(["omarchy-launch-floating-terminal-with-presentation", "'" + root.helper.replace(/'/g, "'\\''") + "' setup"])
  }

  function setSignal(a, b, c) {
    var items = [a, b, c].map(function(s) { return String(s || "").trim() }).filter(function(s) { return s !== "" })
    if (items.length === 0) return false
    root.run(["set"].concat(items))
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
      root.message = exitCode === 0 ? "" : (reply.error || "That did not save. Try again.")
      if (root.queue.length > 0) root.pump()
      else root.refresh()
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

  KeyboardPanel {
    id: panel
    anchorItem: root.anchorItem
    owner: root.barIdentity
    bar: root.bar
    open: root.opened
    centerOnBar: false
    focusTarget: panel.loadedContent
    contentWidth: panel.fittedContentWidth(Style.space(420))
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

      Column {
        id: column
        width: parent.width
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

        // ---- Today's three, click to tick.
        Column {
          visible: !root.needsSetup && !root.gateOpen
          width: parent.width
          spacing: Style.space(2)

          Repeater {
            model: root.info.items || []

            Button {
              required property var modelData
              width: parent.width
              leftAlign: true
              text: (modelData.done ? "■  " : "□  ") + modelData.text
              foreground: modelData.done ? root.dim : root.fg
              fontFamily: root.family
              onClicked: if (!modelData.done) root.run(["done", modelData.id])
            }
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

          Row {
            spacing: Style.space(8)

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
              root.run(["skip", reason])
              text = ""
            }
          }
        }

        PanelSeparator { width: parent.width; visible: !root.needsSetup }

        // ---- Capture to today's inbox.
        TextField {
          id: captureField
          visible: !root.needsSetup
          width: parent.width
          placeholderText: "Capture to inbox, then Enter"
          foreground: root.fg
          font.family: root.family
          Keys.onEscapePressed: root.close()
          onAccepted: {
            var t = text.trim()
            if (t === "") return
            root.run(["capture", t])
            text = ""
          }
        }

        // ---- Next deadlines.
        Column {
          visible: !root.needsSetup && (root.info.deadlines || []).length > 0
          width: parent.width
          spacing: Style.space(4)

          Repeater {
            model: (root.info.deadlines || []).slice(0, 3)

            Item {
              required property var modelData
              width: parent.width
              height: Math.max(dlTitle.implicitHeight, dlWhen.implicitHeight)

              Text {
                id: dlTitle
                anchors.left: parent.left
                anchors.leftMargin: Style.space(4)
                anchors.right: dlWhen.left
                anchors.rightMargin: Style.space(8)
                elide: Text.ElideRight
                textFormat: Text.PlainText
                text: modelData.title
                color: root.fg
                font.family: root.family
                font.pixelSize: Style.font.body
              }
              Text {
                id: dlWhen
                anchors.right: parent.right
                anchors.rightMargin: Style.space(4)
                textFormat: Text.PlainText
                text: String(modelData.label || modelData.due || "").toUpperCase()
                color: modelData.overdue ? root.red : root.dim
                font.family: root.family
                font.pixelSize: Style.font.bodySmall
                font.bold: modelData.overdue === true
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
            color: root.message ? root.red : root.dim
            font.family: root.family
            font.pixelSize: Style.font.caption
          }

          Button {
            id: openButton
            anchors.right: parent.right
            text: "OPEN SLATE"
            foreground: root.fg
            fontFamily: root.family
            onClicked: { root.close(); root.openWebApp() }
          }
        }
      }
    }
  }
}
