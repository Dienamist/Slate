import QtQuick
import qs.Commons
import qs.Ui

// Slate in the bar: "SIGNAL ■□□" (red when the gate is open or it is past
// 13:00 with items left). Left click opens the panel, middle click refreshes,
// right click opens Slate in its web app. All data comes from bin/slate,
// which Panel.qml runs; this file only forwards the bar's panel contract.
BarWidget {
  id: root
  moduleName: "dienamist.slate"

  function injectPanel() {
    var target = panelLoader.item
    if (!target) return
    if ("bar" in target) target.bar = root.bar
    if ("settings" in target) target.settings = root.settings
    if ("anchorItem" in target) target.anchorItem = button
    if ("hostWidget" in target) target.hostWidget = root
  }

  function togglePanel() {
    if (panelLoader.item && panelLoader.item.toggle) panelLoader.item.toggle()
  }

  // Shape contract for shell.summon/hide/toggle routing: the bar looks for
  // open/close/opened on the bar-widget root.
  readonly property bool opened: panelLoader.item ? panelLoader.item.opened === true : false

  function open() {
    if (panelLoader.item && panelLoader.item.openFromHotkey) panelLoader.item.openFromHotkey()
  }

  function close() {
    if (panelLoader.item && panelLoader.item.close) panelLoader.item.close()
  }

  readonly property bool popoutSwitchClosing: panelLoader.item ? panelLoader.item.popoutSwitchClosing === true : false

  function closeForPopoutSwitch() {
    if (panelLoader.item) panelLoader.item.closeForPopoutSwitch()
  }

  readonly property string label: panelLoader.item ? panelLoader.item.label : ""
  readonly property bool alarm: panelLoader.item ? panelLoader.item.alarm === true : false

  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  onBarChanged: injectPanel()
  onSettingsChanged: injectPanel()

  Loader {
    id: panelLoader
    active: true
    source: Qt.resolvedUrl("Panel.qml")
    visible: false
    onLoaded: {
      root.injectPanel()
      Qt.callLater(root.injectPanel)
    }
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    // A vertical bar has room for the squares only.
    text: root.vertical ? root.label.replace(/^SIGNAL\s*/, "") : root.label
    active: root.alarm
    horizontalMargin: 8.75
    verticalPadding: 8.75
    tooltipText: ""
    pressFeedbackButtons: Qt.NoButton

    onPressed: function(b) {
      if (b === Qt.RightButton) { if (panelLoader.item) panelLoader.item.openWebApp() }
      else if (b === Qt.MiddleButton) { if (panelLoader.item) panelLoader.item.refresh() }
      else root.togglePanel()
    }
  }
}
