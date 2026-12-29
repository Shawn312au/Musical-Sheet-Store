# 我的琴谱

放在 iPad 上的琴谱库：拍照或上传 PDF，按调号筛选，演奏时点一下翻页。

打开：<https://shawn312au.github.io/Musical-Sheet-Store/>

- **装到 iPad**：用 Safari 打开上面的网址 → 分享 → View More → Add to Home Screen，打开 Open as Web App。请先装好，再从桌面图标进去放谱子。
- **歌单**：把要连着弹的歌放进一个歌单，拖动排好顺序，弹的时候一首接一首翻下去。可以建多个。
- **置顶**：每周都弹的歌，在首页点一下“置顶”。编歌单时点“加入置顶的歌”，就会按置顶的先后一次全部放进去，已有的不会重复。
- **预览**：编歌单时点歌名，就能看到整份谱，歌名重复也不会选错。
- **空白五线谱**：两首歌要转调时，编歌单点“＋ 空白五线谱”，选放在哪两首中间，保存后打开歌单用 Apple Pencil 写过门。它也会留在曲库里，下次可以再用。
- **搜索**：点搜索框，再点键盘上的麦克风就能说。同音字和拼音也找得到。
- **写笔记**：看谱时直接用 Apple Pencil 写。有三色笔、荧光笔、橡皮和撤销；笔记和原谱分开存，备份和 PDF 都会带上。
- **谱子存在哪里**：只存在自己的设备里（IndexedDB），不会上传，这个仓库里也没有谱子。
- **备份**：点右上角“备份”，把 zip 文件存到 Google Drive。换设备时用“从备份文件恢复”。zip 里是普通的 JPG 图片和一份曲目表，不用这个 App 也能打开。
- **没有网络也能用**：第一次打开后，整个 App 会存在设备里。

## 开发

纯静态网页，没有构建步骤：`python3 -m http.server`，然后打开 <http://localhost:8000>。
改了文件后，把 `sw.js` 里的 `VERSION` 加一，设备才会更新；`app.js` 里的 `APP` 是给人看的版本号。

第三方：[pdf.js](https://github.com/mozilla/pdf.js) 3.11.174、[tesseract.js](https://github.com/naptha/tesseract.js) 5.1.1（均为 Apache-2.0）、[pinyin-pro](https://github.com/zh-lx/pinyin-pro) 3.26.0（MIT），授权文件在 `vendor/` 里。
