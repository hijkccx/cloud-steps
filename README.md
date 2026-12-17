# 云阶

《云阶》是一款在电脑浏览器中游玩的原创 3D 空间解谜游戏。转动桥梁，改变视角，让看似相隔很远的道路在眼前相接。六关均可直接进入。

[**在线试玩 · 从第一关开始**](https://hijkccx.github.io/cloud-steps/)

| 关卡 | 玩法 |
| --- | --- |
| [第一关 · 折影之塔](https://hijkccx.github.io/cloud-steps/) | 借助石像和双层反向旋桥登塔。 |
| [第二关 · 潮汐回廊](https://hijkccx.github.io/cloud-steps/second.html) | 带着唯一的棱镜往返两道闸门。 |
| [第三关 · 倒悬星庭](https://hijkccx.github.io/cloud-steps/third.html) | 沿墙面行走，把脚下的墙板翻成桥。 |
| [第四关 · 留影镜庭](https://hijkccx.github.io/cloud-steps/fourth.html) | 用一道影子交接日月踏板，重排镜桥。 |
| [第五关 · 鸣石峡谷](https://hijkccx.github.io/cloud-steps/fifth.html) | 用钟声联络伙伴，为回程留出一条路。 |
| [第六关 · 逆时钟城](https://hijkccx.github.io/cloud-steps/sixth.html) | 穿梭于两个时代，与石兽一起重启钟城。 |

顶部的“关卡”菜单可直接选择任意一关。前五关通关后可前往下一关。完成标记保存在当前浏览器，浏览器拒绝存储时仍可正常进入和游玩。

## 操作

建议使用宽度至少 960 像素、支持 WebGL 的电脑浏览器。Three.js、样式和其他运行资源均随网页提供，声音由 Web Audio 合成。

- 点击道路：沿当前接通的路线行走。
- 点击机关圆标：先走到可达的控制点，再从右侧面板操作。
- Q / E 或顶部方向按钮：在固定观景台改变观察方向。对应纹样的完整桥头在画面中衔接时，才能跨层通行。
- Z：撤销上一笔完整行走或机关操作；运动途中需要等停稳。
- F：恢复区域跟随；0：全景；滚轮：缩放。全景与跟随只改变取景。
- 第一关 R：转动入口云桥。
- “听一条线索”按主动请求逐级展开。帮助弹窗暂停行走与机关运动。

每关都要实际走进光门才算通关。可以慢慢观察和试错。

## 第一关 · 折影之塔

[![折影之塔实机画面，旅人从粉色树下出发，双层旋桥连接高低错落的塔楼](docs/screenshots/01-tower.jpg)](https://hijkccx.github.io/cloud-steps/)

转动手轮，上下两层桥会朝相反方向转动。站在承载平台上，旅人也能随桥换位。试着把石像送上升降台，再切换视角，看看哪两段金边桥头能接成一条路。

## 第二关 · 潮汐回廊

[![潮汐回廊实机画面，蓝色十字摆桥横跨水池，两侧分布着吊台和闸门](docs/screenshots/02-tide.jpg)](https://hijkccx.github.io/cloud-steps/second.html)

只有一枚棱镜，可以拿起携带，或插入西槽、东槽、冠槽。西槽为摆桥和潮台供能，东槽为潮台和东闸供能。取走棱镜后，已经停稳的平台保持原位。

A、B 两座潮台由配重链连接：低潮 A 在下层、B 在上层；平潮两台都在中层；高潮 A 在上层、B 在下层。潮台可以载人，站台和北台阀门也能调整潮位。

十字摆桥在东西向、南北向之间转动，可载人换位。它由西槽单独供能，移走棱镜前需要规划好桥的方向和之后的归路。

西闸需要西槽供能与高潮水压；东闸需要东槽供能、B 台停在上层。从闸内扣住卡扣，可以在断能时保留通路，并分别打开返回斜梯与三纹短板，让同一枚棱镜继续转运。两道闸门都固定后，将棱镜送入冠槽，再从正确方向跨过日纹接口抵达归门。

## 第三关 · 倒悬星庭

[![倒悬星庭实机画面，紫色星轨围绕立体庭院，拱门倒挂在旅人上方](docs/screenshots/03-star.jpg)](https://hijkccx.github.io/cloud-steps/third.html)

旅人站在转角舱内时，可以随脚下的舱板转动四分之一圈。下舱连接地面与侧墙，上舱连接侧墙与天花板。抵达天花板后，可以选择「仰视」看清脚下的星廊。

地面、墙面和顶面各有一个转塔手轮，三面廊板会随着同一个转塔档位改变。竖起的星纹廊板可以贴墙登高。到另一侧的翻板台后，可把这块板翻成水平的倒悬桥。顶面两组同纹接口需要从各自的观察方向对齐。

倒悬星轨的滑舱可载人在西站、中站和东站之间移动，每次只能走相邻一站。中站短桥受东站拨杆控制，连接翻面廊板的手轮。可以从滑舱返回之前的站点并撤销误操作。

## 第四关 · 留影镜庭

[![留影镜庭实机画面，镜桥悬在水面上，日月踏板分布在两侧石台](docs/screenshots/04-mirror.jpg)](https://hijkccx.github.io/cloud-steps/fourth.html)

旅人在日纹或月纹踏板上可以留下影子。新踏板接手时，原来的踏板同时失去供能。旅人留在固定平台上，旧桥收回，新的路可通过相应角度接通。中央平台和高台的手轮控制同一座镜桥，两次转动改变它接向哪一侧。日纹供能、镜桥与桥口对齐后，走进光门完成关卡。

## 第五关 · 鸣石峡谷

[![鸣石峡谷实机画面，旅人与苔团站在峡谷一端，岩角守在另一层石路上](docs/screenshots/05-canyon.jpg)](https://hijkccx.github.io/cloud-steps/fifth.html)

点击苔团或岩角的交谈标记，旅人会沿接通的石路走到交谈点。两个钟台各能发出两种钟声，共用的回音能召苔团回到回声踏板，最远的踏板只能由塔钟召唤。岩角可以在两处支点之间换位，每次只能帮一段桥。

回声塔的去路和回程使用不同的桥。塔上的配重控制回程桥，苔团换位会改变去路和回程的可用状态。回到主路后，两位伙伴还需为终桥各撑住一端。桥口在指定视角下对齐后，旅人实际走入峡谷光门才算通关。

## 第六关 · 逆时钟城

[![逆时钟城实机画面，星空下的悬浮钟楼、巨型齿轮和倒悬镜室](docs/screenshots/06-clock.jpg)](https://hijkccx.github.io/cloud-steps/sixth.html)

「逆时钟城」有过去和未来两个时代。点击金色地名或相连的道路前往平台，再用左侧面板交谈和操作。可以用“预览”查看另一个时代，当地的钟亮起后才能真正穿越。小砾会沿平桥跟随旅人，切换时间时留在当地。成年后的岩守能在不同庭院帮忙搭桥、挡住齿轮或压住重闸。

钟楼上下层的旋桥反向转动。水车启动后，未来的回旋梯升起。发条上紧前，如果下桥朝着南岸，从下层登楼会顺势带着双桥转半圈。光门需要三钟、水车、重闸、西轮、修剪过的树根、移开的视线以及正确的桥位和视角。

点“提示”可以依次查看线索、位置和具体动作。提示根据当前状态计算，走错路也能用。按 Z 撤销，滚轮缩放，点击“全景”复原。每次到达平台或操作完成时，本关记录会自动存到当前浏览器的 `cloudsteps-clock-v1`。重新开始会清除途中进度，保留通关标记。

## 开发与部署

本地运行 `node server.mjs`，打开 <http://127.0.0.1:4173/>，然后使用关卡菜单。

GitHub Pages 通过 [发布工作流](.github/workflows/pages.yml) 部署 `dist/`。向 `main` 推送游戏文件或发布工作流的更新时会自动部署，也可以在 GitHub Actions 中手动运行。

主要源码：

- `dist/main.js`、`tower-layout.js`、`tower-state.js`、`tower-scene.js`：第一关。
- `dist/second-main.js`、`tide-layout.js`、`tide-state.js`、`tide-scene.js`：第二关。
- `dist/third-main.js`、`star-state.js`、`star-scene.js`：第三关。
- `dist/fourth-main.js`、`mirror-state.js`、`mirror-scene.js`：第四关。
- `dist/fifth-main.js`、`canyon-state.js`、`canyon-scene.js`：第五关。
- 第六关使用 `dist/sixth-main.js`、`clock-state.js`、`clock-solve.js`、`clock-layout.js` 和 `clock-scene.js`。
- `dist/scene-kit.js`：第二关生产场景与几何验证共用的构建器及旅人模型。
- `dist/chapters.js`、`chapters.css`：关卡导航、完成标记和第二关界面配色。
- `scripts/export-cloudflare.mjs`：递归收集三页依赖并导出部署包。

检查命令：
    npm test
    npm run test:geometry
    npm run test:browser
    npm run test:desktop

浏览器检查需要先启动本地服务器，并具备电脑 Chrome 和开发依赖。验证只通过实际鼠标、键盘操作；诊断接口只读，不提供跳关或状态改写。验证结果见 VALIDATION.md。
