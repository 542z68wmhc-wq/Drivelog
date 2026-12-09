(() => {
    let stream;
    let activeVideo;
    let animationFrame;
    let scanning = false;
    let generation = 0;

    function stop() {
        generation++;
        scanning = false;
        if (animationFrame) cancelAnimationFrame(animationFrame);
        if (stream) stream.getTracks().forEach(track => track.stop());
        if (activeVideo) activeVideo.srcObject = null;
        activeVideo = undefined;
        stream = undefined;
        animationFrame = undefined;
    }

    async function start(video, receiver) {
        stop();
        const activeGeneration = generation;
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof window.jsQR !== "function") {
            throw new Error("Der QR-Scanner ist in diesem Browser nicht verfügbar. Wähle das Fahrtenbuch manuell aus.");
        }

        const cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (activeGeneration !== generation) {
            cameraStream.getTracks().forEach(track => track.stop());
            return;
        }
        stream = cameraStream;
        activeVideo = video;
        video.srcObject = stream;
        await video.play();
        scanning = true;
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });

        const scanFrame = async () => {
            if (!scanning) return;
            if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                context.drawImage(video, 0, 0, canvas.width, canvas.height);
                const image = context.getImageData(0, 0, canvas.width, canvas.height);
                const result = window.jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
                if (result) {
                    stop();
                    await receiver.invokeMethodAsync("OnQrCodeDetected", result.data);
                    return;
                }
            }
            animationFrame = requestAnimationFrame(scanFrame);
        };
        animationFrame = requestAnimationFrame(scanFrame);
    }

    window.driveLogQrScanner = { start, stop };
})();
