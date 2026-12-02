import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, statSync } from 'node:fs';
import { resolve, relative, dirname, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const project=process.cwd(),dist=resolve(project,'dist'),stage=resolve(project,'outputs/cloudflare-chapters-v5.1');
const archive=resolve(project,'云阶-三关进阶版-Cloudflare-Pages.zip');
if(existsSync(stage)||existsSync(archive))throw new Error('本次导出目录或压缩包已存在，请换一个输出位置以保留已有文件。');
const files=new Set(),queue=['index.html','second.html','third.html','vendor/THREE-LICENSE.txt'];
while(queue.length){
  const name=queue.shift().replaceAll('\\','/');if(files.has(name))continue;
  const absolute=resolve(dist,name);
  if(!absolute.startsWith(dist+sep)||!existsSync(absolute)||!statSync(absolute).isFile())throw new Error('缺少运行资源：'+name);
  files.add(name);
  const source=readFileSync(absolute,'utf8'),refs=[];
  if(name.endsWith('.html'))for(const m of source.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g))refs.push(m[1]);
  if(name.endsWith('.js'))for(const m of source.matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?)['"](\.[^'"]+)['"]/g))refs.push(m[1]);
  if(name.endsWith('.css'))for(const m of source.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g))refs.push(m[1]);
  for(const ref of refs){
    if(ref.startsWith('#')||ref.startsWith('data:')||ref==='./'||ref==='/')continue;
    if(/^(https?:)?\/\//.test(ref))throw new Error('部署包引用了外部资源：'+ref);
    const target=resolve(ref.startsWith('/')?dist:dirname(absolute),ref.replace(/^\//,'').split(/[?#]/)[0]);
    queue.push(relative(dist,target).replaceAll('\\','/'));
  }
}
mkdirSync(stage,{recursive:true});
const manifest=[];
for(const name of [...files].sort()){
  const source=resolve(dist,name),destination=resolve(stage,name);mkdirSync(dirname(destination),{recursive:true});copyFileSync(source,destination);
  const bytes=readFileSync(source);manifest.push({name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
}
const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:project,encoding:'utf8',windowsHide:true}).trim();
const instructions=[
'云阶三关进阶版 / Cloudflare Pages 部署包',
'版本 5.1.0（2026-12-02）',
'包含折影之塔、潮汐回廊与倒悬星庭。',
'',
'上传：Cloudflare 控制台 → Workers & Pages → Pages → 直接上传 / Drag and drop。',
'上传整个 ZIP，填写项目名称并点击部署。完成后使用返回的 pages.dev 网址访问。',
'本包为已整理好的静态网站，不需要安装依赖、选择框架、填写构建命令或 API Key。',
'',
'ZIP 根目录直接有 index.html、second.html 和 third.html。若解压上传，选择包含 index.html 的一层，保持 vendor 目录完整。',
'前两关通关后可进入下一关，也可以打开顶部“关卡”菜单直接选择。',
'关卡完成标记保存在当前浏览器本地。换浏览器或清除数据会重置标记，但仍可直接选择任意关卡。',
'电脑浏览器建议至少960像素宽，并开启WebGL。音乐在点击开始后播放。',
'通过Cloudflare或本地HTTP网站打开；直接双击HTML可能受浏览器模块访问限制。',
'',
'操作：鼠标点击道路和机关，Q/E在观景台换向，Z撤销，F跟随，0全景，滚轮缩放。',
'三关都支持逐级提示、重玩和音量设置。源码脚本可直接阅读修改，Three.js 许可证随包提供。',
'',
'官方网站上传说明：https://developers.cloudflare.com/pages/get-started/direct-upload/',
'导出源码提交：'+commit,
''
].join('\r\n');
writeFileSync(resolve(stage,'DEPLOY.txt'),instructions,'utf8');
writeFileSync(resolve(project,'outputs/Cloudflare-Pages-三关进阶版上传说明.txt'),instructions,'utf8');
const psQuote=text=>"'"+text.replaceAll("'","''")+"'";
const command="Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory("+psQuote(stage)+", "+psQuote(archive)+", [System.IO.Compression.CompressionLevel]::Optimal, $false)";
execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{cwd:project,windowsHide:true,stdio:'pipe'});
mkdirSync(resolve(project,'qa'),{recursive:true});
const result={commit,stage,archive,zipBytes:statSync(archive).size,files:manifest};
writeFileSync(resolve(project,'qa/cloudflare-chapters-manifest.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify({archive,zipBytes:result.zipBytes,gameFiles:manifest.length,stage},null,2));
