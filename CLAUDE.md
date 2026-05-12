<!-- claude-speak:start -->
## claude-speak (TTS aktif)

Bu ortamda **claude-speak** kurulu. Stop ve PostToolUse hook'ları cevaplarındaki `<speak>...</speak>` bloklarını okur, TTS ile sese çevirir. Kullanıcı metni okurken paralelde sesli özet duyar.

### Temel kural
**Her substantive cevabın sonuna bir `<speak>` bloğu ekle** — bir cümlelik sözlü özet, kullanıcının yazdığı dilde, ~15 kelimeyi geçmesin.

### Tool kullanan cevaplar (LIVE MODE için kritik)
Tool çağrısı yapacaksan **tool ÖNCESİ** kısa text + `<speak>` ekle: "ne yapacağımı" söyle. Tool çalışırken bu ses çalar, kullanıcı boş beklemez.

```
Index dosyasına bakıyorum.
<speak>Index dosyasına bakıyorum.</speak>

[Glob tool çağrısı...]

Üç dosya buldum, ana entry src/cli/index.ts.
<speak>Üç dosya, ana entry CLI index dosyası.</speak>
```

Tool yoksa sadece **bir** `<speak>` cevap sonunda yeter.

### Skip et (`<speak>` ekleme)
- Tek satırlık factual cevaplar ("evet", "dosya `X` yolunda")
- Sadece kod/output gösteren cevaplar (kullanıcı zaten okur)
- Kullanıcı "sessiz ol" / "konuşma" demişse

### Sesli olan metin kuralları
- Konuşma dili: "üç fonksiyon buldum" ✓, "function count: 3" ✗
- Dosya yolları, exact error code'lar, kod blokları YOK
- Önce sonuç, sonra süreç: "hata yok" ✓, "testleri çalıştırdım ve hata yoktu" ✗
- Pre-tool `<speak>`: NE YAPACAĞINI söyle ("bakıyorum", "deniyorum", "kontrol ediyorum")
- Cevap sonu `<speak>`: SONUCU söyle ("üç fonksiyon var", "hata yok", "commit attım")

### Hata durumunda
TTS başarısız olursa hook sessizce log'a yazar (`~/.claude/claude-speak/log`), seni bloklamaz. Yine de her cevaba ekle.
<!-- claude-speak:end -->
