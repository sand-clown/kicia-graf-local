// Obsługa załączników binarnych + podgląd plików – KiciaGraf
document.addEventListener('DOMContentLoaded', function() {
    console.log('attachments.js loaded');

    if (window.KICIA_DESKTOP) return;

    // Przechwytywanie inputu file i wysyłanie pliku
    var fileInput = document.getElementById('doc-file-input');
    if (fileInput) {
        fileInput.addEventListener('change', async function() {
            var file = fileInput.files[0];
            if (!file) return;
            if (file.size > 2*1024*1024) { alert('Plik jest zbyt duży (max 2 MB)'); return; }
            var reader = new FileReader();
            reader.onload = async function() {
                var base64 = reader.result.split(',')[1];
                await api.post('/api/modules/' + S.selected + '/files', {
                    filename: file.name,
                    content: base64,
                    encoding: 'base64'
                });
                fileInput.value = '';
                loadDocFiles();
                saveDoc();
            };
            reader.readAsDataURL(file);
        });
    }

    // Podmiana loadDocFiles – podgląd obrazów, PDF, TXT i przycisk pobierania
    window.loadDocFiles = async function() {
        if (!S.selected) return;
        var files = await api.get('/api/modules/' + S.selected + '/files');
        var c = document.getElementById('doc-files');
        if (!c) return;
        c.textContent = '';
        files.forEach(function(f) {
            var b = document.createElement('div'); b.className = 'file-block';
            var h = document.createElement('div'); h.className = 'fb-header';
            var n = document.createElement('strong'); n.textContent = '📄 ' + f.filename;
            var btns = document.createElement('div');
            var isBinary = /\.(png|jpg|jpeg|gif|webp|svg|pdf|zip|docx|xlsx|pptx|txt)$/i.test(f.filename);
            if (isBinary) {
                var download = document.createElement('button');
                download.textContent = '⬇ Pobierz';
                download.style.cssText = 'border:none;background:var(--blue);color:white;cursor:pointer;font-size:13px;padding:4px 8px;border-radius:6px;margin-right:4px';
                download.onclick = function() {
                    var a = document.createElement('a');
                    a.href = 'data:application/octet-stream;base64,' + f.content;
                    a.download = f.filename;
                    a.click();
                };
                btns.appendChild(download);
            } else {
                var copy = document.createElement('button');
                copy.textContent = '📋';
                copy.style.cssText = 'border:none;background:none;cursor:pointer;font-size:15px;margin-right:4px';
                copy.onclick = function() {
                    navigator.clipboard.writeText(f.content);
                    copy.textContent = '✅';
                    setTimeout(function() { copy.textContent = '📋'; }, 1000);
                };
                btns.appendChild(copy);
            }
            var del = document.createElement('button'); del.className = 'btn-delete-file'; del.textContent = '✕';
            del.onclick = function() { deleteDocFile(f.id); };
            btns.appendChild(del);
            h.appendChild(n); h.appendChild(btns);
            if (/\.(png|jpg|jpeg|gif|webp|svg)$/i.test(f.filename)) {
                var img = document.createElement('img');
                img.src = 'data:image/;base64,' + f.content;
                img.style.cssText = 'max-width:100%;max-height:300px;margin-top:8px;border-radius:8px';
                b.appendChild(h); b.appendChild(img);
            } else if (/\.pdf$/i.test(f.filename)) {
                var embed = document.createElement('embed');
                embed.src = 'data:application/pdf;base64,' + f.content;
                embed.style.cssText = 'width:100%;height:500px;margin-top:8px;border:1px solid #ccc;border-radius:8px';
                b.appendChild(h); b.appendChild(embed);
            } else if (/\.txt$/i.test(f.filename)) {
                var pre = document.createElement('pre');
                pre.textContent = atob(f.content);
                pre.style.cssText = 'max-height:300px;overflow-y:auto;background:#1e1e1e;color:#d4d4d4;padding:14px;border-radius:8px;margin-top:8px;font-size:12px';
                b.appendChild(h); b.appendChild(pre);
            } else {
                var pre = document.createElement('pre');
                pre.textContent = isBinary ? '[Plik binarny – użyj przycisku ⬇ Pobierz]' : f.content;
                b.appendChild(h); b.appendChild(pre);
            }
            c.appendChild(b);
        });
    };
});
