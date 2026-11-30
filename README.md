# 云阶 · 双章旅程

电脑浏览器中的原创 3D 空间解谜游戏。第一关「折影之塔」保留三方向错视、双层反向旋桥与石像供能；第二关「潮汐回廊」加入对重潮台、可携带棱镜和两道闸门的回程规划。

公开试玩：<https://cloud-steps-garden.dewytoast19.chatgpt.site/>

第二关直达：<https://cloud-steps-garden.dewytoast19.chatgpt.site/second.html>

两页顶部的“关卡”菜单都可直接选择关卡。第一关通关后有“前往第二关”入口；已经玩过第一关的玩家可直接进入第二关。完成标记保存在当前浏览器，浏览器拒绝存储时仍可正常进入和游玩。

## 操作

建议使用宽度至少 960 像素、支持 WebGL 的电脑浏览器。Three.js、样式和其他运行资源均随网页提供，声音由 Web Audio 合成。

- 点击道路：沿当前接通的路线行走。
- 点击机关圆标：先走到可达的控制点，再从右侧面板操作。
- Q / E 或顶部方向按钮：在固定观景台改变观察方向。对应纹样的完整桥头在画面中衔接时，才能跨层通行。
- Z：撤销上一笔完整行走或机关操作；运动途中需要等停稳。
- F：恢复区域跟随；0：全景；滚轮：缩放。全景与跟随只改变取景。
- 第一关 R：转动入口云桥。
- “听一条线索”按主动请求逐级展开。帮助弹窗暂停行走与机关运动。

两关均需实际走进光门终点，操作机关本身不会直接通关。没有反应速度要求或限时失败。

## 第二关机关

只有一枚棱镜，可以拿起携带，或插入西槽、东槽、冠槽。西槽为摆桥和潮台供能，东槽为潮台和东闸供能。取走棱镜后，已经停稳的平台保持原位。

A、B 两座潮台由配重链连接：低潮 A 在下层、B 在上层；平潮两台都在中层；高潮 A 在上层、B 在下层。潮台可以载人，站台和北台阀门也能调整潮位。

十字摆桥在东西向、南北向之间转动，可载人换位。它由西槽单独供能，移走棱镜前需要规划好桥的方向和之后的归路。

西闸需要西槽供能与高潮水压；东闸需要东槽供能、B 台停在上层。从闸内扣住卡扣，可以在断能时保留通路，并分别打开返回斜梯与三纹短板，让同一枚棱镜继续转运。两道闸门都固定后，将棱镜送入冠槽，再从正确方向跨过日纹接口抵达归门。

## 开发与部署

本地运行 `node server.mjs`，打开 <http://127.0.0.1:4173/> 或 <http://127.0.0.1:4173/second.html>。浏览器游玩无需安装 Node；这个命令只用于本地 HTTP 预览。

Cloudflare 两关部署包为 `云阶-第一二关-Cloudflare-Pages.zip`，根目录直接有 index.html 和 second.html，包含中文部署说明、相对资源依赖及 Three.js MIT 许可证。可用 Pages 的 Direct Upload 上传。旧版单关 ZIP 和旧单文件保留，不覆盖。

主要源码：

- `dist/main.js`、`tower-layout.js`、`tower-state.js`、`tower-scene.js`：第一关。
- `dist/second-main.js`、`tide-layout.js`、`tide-state.js`、`tide-scene.js`：第二关。
- `dist/scene-kit.js`：第二关生产场景与几何验证共用的构建器及旅人模型。
- `dist/chapters.js`、`chapters.css`：关卡导航、完成标记和第二关界面配色。
- `scripts/export-cloudflare.mjs`：递归收集两页依赖并导出部署包。

检查命令：

    npm test
    npm run test:geometry
    npm run test:browser
    npm run test:desktop

导出部署包（Windows，输出位置需尚未存在以保留已有文件）：

    npm run package:cloudflare

浏览器检查需要先启动本地服务器，并具备电脑 Chrome 和开发依赖。验证只通过实际鼠标、键盘操作；诊断接口只读，不提供跳关或状态改写。验证结果见 VALIDATION.md。
