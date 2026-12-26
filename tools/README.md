# 同网邀请的二维码组件

邀请卡可离线生成和保存二维码。构建好的 JAR 包含以下组件，运行时无需安装其他工具。

- [ZXing Core 3.5.3](https://github.com/zxing/zxing/tree/zxing-3.5.3/core) 用于生成大厅码和解码验证，采用 [Apache License 2.0](Apache-2.0.txt)。
- [qrcode-generator 2.0.4](https://www.npmjs.com/package/qrcode-generator/v/2.0.4) 用于在房主的本地邀请卡上生成带六位房号的二维码。文件来自发布包的 `dist/qrcode.js`，在 `src/main/resources/invite/qrcode.js` 中保留作者 Kazuhiko Arase 的版权信息及 MIT 许可。原始文件 SHA-256 为 `79ec86f82856005b1c887905cfccfcfbec3821ca61c7fd5a952faa5f778f791c`。仓库副本补充了许可正文并统一了行尾。
