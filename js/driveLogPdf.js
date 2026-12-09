(() => {
    const german = new Intl.DateTimeFormat("de-DE");
    const kilometers = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

    function tripDate(value) {
        if (!value) return "";
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
        return german.format(match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(value));
    }

    function routeText(stops) {
        return Array.isArray(stops) ? stops.filter(Boolean).join("\n") : "";
    }

    function createDocument(data) {
        if (!window.jspdf || typeof window.jspdf.jsPDF !== "function") {
            throw new Error("Die lokale PDF-Bibliothek ist nicht verfügbar.");
        }
        const document = new window.jspdf.jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
        if (typeof document.autoTable !== "function") throw new Error("Die lokale PDF-Tabellenbibliothek ist nicht verfügbar.");

        document.setProperties({ title: "Fahrtenbuch", subject: "Lokaler DriveLog-PDF-Export", creator: "DriveLog" });
        let y = 12;
        document.setFillColor(49, 92, 77);
        document.roundedRect(10, y, 277, 25, 3, 3, "F");
        document.setTextColor(255, 255, 255);
        document.setFont("helvetica", "bold");
        document.setFontSize(18);
        document.text("Fahrtenbuch", 16, y + 9);
        document.setFont("helvetica", "normal");
        document.setFontSize(8);
        document.text(`Zeitraum: ${data.periodLabel}`, 16, y + 16);
        document.text(`Erstellt: ${new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" }).format(new Date())}`, 16, y + 21);
        document.setTextColor(32, 39, 32);
        y = 44;

        for (const group of data.groups) {
            if (y > 160) {
                document.addPage();
                y = 14;
            }
            document.setFont("helvetica", "bold");
            document.setFontSize(11);
            document.setTextColor(49, 92, 77);
            document.text(group.name, 10, y);
            document.setFont("helvetica", "normal");
            document.setFontSize(8);
            document.setTextColor(80, 87, 80);
            const vehicle = [group.manufacturer, group.model].filter(Boolean).join(" ");
            const details = [vehicle, group.licensePlate ? `Kennzeichen ${group.licensePlate}` : ""].filter(Boolean).join(" - ");
            if (details) document.text(details, 10, y + 5);
            y += details ? 9 : 4;

            const rows = [...group.trips].sort((a, b) => new Date(a.date) - new Date(b.date)).map(trip => {
                const times = [trip.startDateTime ? new Date(trip.startDateTime).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "", trip.endDateTime ? new Date(trip.endDateTime).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : ""].filter(Boolean).join(" - ");
                return [times ? `${tripDate(trip.date)}\n${times}` : tripDate(trip.date), trip.startAddress || "", routeText(trip.intermediateStops), trip.destinationAddress || "", kilometers.format(Number(trip.effectiveKilometers || 0)), trip.purpose || ""];
            });

            document.autoTable({
                startY: y,
                head: [["Datum / Zeit", "Startort", "Zwischenziele", "Zielort", "km", "Fahrtzweck"]],
                body: rows,
                theme: "grid",
                margin: { left: 10, right: 10, top: 12, bottom: 12 },
                styles: { font: "helvetica", fontSize: 7.5, cellPadding: 2, overflow: "linebreak", valign: "top", textColor: [39, 45, 39], lineColor: [225, 229, 222], lineWidth: 0.15 },
                headStyles: { fillColor: [49, 92, 77], textColor: [255, 255, 255], fontStyle: "bold" },
                columnStyles: { 0: { cellWidth: 25 }, 1: { cellWidth: 64 }, 2: { cellWidth: 53 }, 3: { cellWidth: 64 }, 4: { cellWidth: 18, halign: "right" }, 5: { cellWidth: 48 } },
                showHead: "everyPage",
                rowPageBreak: "avoid"
            });
            y = document.lastAutoTable.finalY + 5;
            if (y > 180) {
                document.addPage();
                y = 16;
            }
            document.setFont("helvetica", "bold");
            document.setFontSize(9);
            document.setTextColor(49, 92, 77);
            document.text(`${group.trips.length} Fahrt${group.trips.length === 1 ? "" : "en"} - ${kilometers.format(group.totalKilometers)} km`, 10, y);
            y += 12;
        }

        const pages = document.getNumberOfPages();
        for (let page = 1; page <= pages; page++) {
            document.setPage(page);
            document.setFont("helvetica", "normal");
            document.setFontSize(8);
            document.setTextColor(110, 117, 110);
            document.text(`DriveLog - lokal erstellt - Seite ${page} von ${pages}`, 287, 204, { align: "right" });
        }
        return document;
    }

    async function exportPdf(data, action) {
        const popup = action === "open" || action === "print" ? window.open("about:blank", "_blank") : null;
        const pdfDocument = createDocument(data);
        const blob = pdfDocument.output("blob");
        let file;
        if (typeof File === "function") file = new File([blob], data.filename, { type: "application/pdf" });

        if (action === "share" && file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
            try {
                await navigator.share({ title: "Fahrtenbuch", files: [file] });
                return "shared";
            } catch (error) {
                if (error && error.name === "AbortError") return "cancelled";
            }
        }

        const url = URL.createObjectURL(blob);
        if (popup && !popup.closed) {
            if (action === "print") popup.addEventListener("load", () => popup.print(), { once: true });
            popup.location.href = url;
            setTimeout(() => URL.revokeObjectURL(url), 60000);
            return action;
        }

        const link = window.document.createElement("a");
        link.href = url;
        link.download = data.filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        return "downloaded";
    }

    window.driveLogPdf = { exportPdf };
})();
