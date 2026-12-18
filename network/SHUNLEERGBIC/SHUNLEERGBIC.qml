import QtQuick 2.15
import QtQuick.Controls 2.15

Item {
    anchors.fill: parent
    Column {
        width: Math.min(parent.width, 470)
        spacing: 10
        Text {
            width: parent.width
            text: "SHUNLEE RGBIC"
            font.bold: true
            font.pixelSize: 18
            color: theme.primarytextcolor
        }
        Text {
            width: parent.width
            wrapMode: Text.WordWrap
            color: theme.primarytextcolor
            text: "Add the IPv4 address of your Surplife RGBIC controller. No account or token required. Start with Uniform mode; 20-zone mode is experimental."
        }
        Row {
            spacing: 8
            TextField {
                id: ipInput
                width: 220
                placeholderText: "Controller IPv4 address"
                onAccepted: { discovery.forceDiscover(text); text = "" }
            }
            Button {
                text: "Add"
                enabled: ipInput.text.length > 0
                onClicked: { discovery.forceDiscover(ipInput.text); ipInput.text = "" }
            }
        }
        Repeater {
            model: service.controllers
            delegate: Rectangle {
                width: 450
                height: 66
                radius: 5
                color: "#20242a"
                property var dev: model.modelData.obj
                Column {
                    anchors.left: parent.left
                    anchors.leftMargin: 12
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 5
                    Text { text: typeof dev.name === "function" ? dev.name() : String(dev.name || "SHUNLEE RGBIC"); font.bold: true; color: theme.primarytextcolor }
                    Text { text: (typeof dev.ip === "function" ? dev.ip() : String(dev.ip || "")) + ":5577"; color: theme.primarytextcolor }
                }
                Button {
                    anchors.right: parent.right
                    anchors.rightMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    text: "Forget"
                    onClicked: discovery.forceDelete(typeof dev.ip === "function" ? dev.ip() : dev.ip)
                }
            }
        }
    }
}
