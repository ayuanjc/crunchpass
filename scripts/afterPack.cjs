// 打包后处理：在不能运行 rcedit 的环境（Linux 交叉打包）里，用纯 JS 的 resedit 给 Windows exe 写入图标和版本信息
const fs = require('node:fs');
const path = require('node:path');

exports.default = async function afterPack(ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const exe = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.exe`);
  if (!fs.existsSync(exe)) return;
  const ResEdit = await import('resedit');
  const pe = ResEdit.NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(pe);
  const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, '..', 'build', 'icon.ico')));
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const id = groups.length ? groups[0].id : 1;
  const lang = groups.length ? groups[0].lang : 1033;
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, ico.icons.map((i) => i.data));
  const version = String(ctx.packager.appInfo.version || '0.0.0');
  const vis = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  const vi = vis.length ? vis[0] : ResEdit.Resource.VersionInfo.createEmpty();
  // 版本号可能是 0.3.0-beta.1 这种：直接 Number() 会得到 NaN，写进 PE 版本资源会显示成 0.0.0
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  const [a, b, c] = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
  vi.setFileVersion(a, b, c, 0, 1033);
  vi.setProductVersion(a, b, c, 0, 1033);
  const langs = vi.getAllLanguagesForStringValues();
  for (const l of langs.length ? langs : [{ lang: 1033, codepage: 1200 }]) {
    vi.setStringValues(l, {
      FileDescription: '知舍 AI 考前突击复习助手',
      ProductName: '知舍 AI',
      CompanyName: 'ayuanjc',
      LegalCopyright: 'Apache-2.0',
      OriginalFilename: path.basename(exe),
      InternalName: 'ZhisheAI',
      FileVersion: version,
      ProductVersion: version,
    });
  }
  vi.outputToResourceEntries(res.entries);
  res.outputResource(pe);
  fs.writeFileSync(exe, Buffer.from(pe.generate()));
  console.log('  • 已写入图标和版本信息', exe);
};
