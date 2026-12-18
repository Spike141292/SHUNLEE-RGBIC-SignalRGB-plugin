import QtQuick 2.15
import QtQuick.Controls 2.15
Item {
    anchors.fill: parent
    Column {
        width: Math.min(parent.width, 470)
        spacing: 10
        Text { text: "SHUNLEE RGBIC – Network Relay"; font.bold: true; color: theme.primarytextcolor }
        Text { width: parent.width; wrapMode: Text.WordWrap; color: theme.primarytextcolor; text: "Internal TCP transport for SHUNLEE RGBIC. No configuration required. Add your controller from the main SHUNLEE RGBIC service." }
    }
}
