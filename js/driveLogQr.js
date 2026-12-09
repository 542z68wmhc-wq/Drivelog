(() => {
    function escapeHtml(value) {
        return String(value || "").replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
        })[character]);
    }

    function imageFromSvg(svg) {
        return new Promise((resolve, reject) => {
            const image = new Image();
            const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
            image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
            image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Der QR-Code konnte nicht als Bild erstellt werden.")); };
            image.src = url;
        });
    }

    async function downloadPng(svg, filename) {
        const image = await imageFromSvg(svg);
        const canvas = document.createElement("canvas");
        const size = 1024;
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, size, size);
        context.drawImage(image, 32, 32, size - 64, size - 64);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error("Der QR-Code konnte nicht gespeichert werden.");
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.href = url;
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function print(svg, title, subtitle) {
        const popup = window.open("", "_blank");
        if (!popup) throw new Error("Das Druckfenster wurde blockiert. Erlaube Pop-ups oder speichere den QR-Code als PNG.");
        popup.document.open();
        popup.document.write(`<!doctype html><html lang="de"><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font-family:system-ui,sans-serif;text-align:center;padding:35px;color:#202720}svg{width:75mm;height:75mm}h1{font-size:21px;margin:12px 0 4px}p{margin:0;color:#505950}</style><body><main>${svg}<h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p></main><script>window.onload=()=>window.print();window.onafterprint=()=>window.close();</script></body></html>`);
        popup.document.close();
    }

    window.driveLogQr = { downloadPng, print };
})();
