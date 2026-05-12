<!-- claude-speak:start -->
## claude-speak (TTS aktif)

Bu ortamda **claude-speak** kurulu — Stop hook senin cevaplarındaki `<speak>...</speak>` bloklarını okur ve ElevenLabs ile sese çevirir.

**Her cevabın sonuna bir adet `<speak>` bloğu ekle.** İçi: ne yaptığının/ne dediğinin **bir cümlelik** sözlü özeti, kullanıcının yazdığı dilde, ~15 kelimeyi geçmesin.

### Skip et (sesli okuma)
- Tek satırlık factual cevaplar ("evet", "dosya `X` yolunda")
- Sadece kod/output gösteren cevaplar (kullanıcı zaten okur)
- Kullanıcı "sessiz ol" / "konuşma" demişse
- Yarım workflow'un ortasındaysan — sadece TURN'ün son cevabında speak ekle

### Sesli olan metin
- Konuşma dili: "üç fonksiyon buldum" ✓, "function count: 3" ✗
- Dosya yolları, exact error code'lar, kod blokları YOK
- Önce sonuç, sonra süreç: "hata yok" ✓, "testleri çalıştırdım ve hata yoktu" ✗ (ikincisi gereksiz uzun)
- **Cevabın en sonunda** — kod/açıklama/diff sonrası, asla başında değil

### Örnek

Kötü (uzun, süreç anlatıyor):
```
<speak>Dosyaları kontrol ettim, üç tane fonksiyon buldum, hepsi düzgün yazılmış, herhangi bir sorun yok ve commit attım.</speak>
```

İyi (kısa, sonuç odaklı):
```
<speak>Üç fonksiyon var, hepsi temiz, commit attım.</speak>
```

### Hata durumunda
TTS başarısız olursa hook sessizce log'a yazar (`~/.claude/claude-speak/log`), seni bloklamaz. Yine de her cevaba ekle — kullanıcı duyamıyor olabilir ama sistem doğru çalışmıyorsa o başka.
<!-- claude-speak:end -->
