(() => {
    let lastGeocodeRequest = 0;

    function currentPosition() {
        return new Promise((resolve, reject) => {
            if (!navigator.geolocation) {
                reject(new Error("Dieser Browser unterstützt keine Standortbestimmung. Du kannst die Adresse manuell eingeben."));
                return;
            }

            navigator.geolocation.getCurrentPosition(position => resolve({
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                accuracyMeters: position.coords.accuracy,
                capturedAt: new Date(position.timestamp).toISOString()
            }), error => {
                const messages = {
                    1: "Standortfreigabe verweigert. Du kannst die Adresse manuell eingeben.",
                    2: "Der Standort ist derzeit nicht verfügbar. Du kannst die Adresse manuell eingeben.",
                    3: "Die Standortbestimmung hat zu lange gedauert. Du kannst die Adresse manuell eingeben."
                };
                reject(new Error(messages[error.code] || "Standort konnte nicht bestimmt werden. Du kannst die Adresse manuell eingeben."));
            }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
        });
    }

    function formatAddress(result) {
        const address = result.address || {};
        const street = [address.road || address.pedestrian || address.footway, address.house_number].filter(Boolean).join(" ");
        const postalTown = [address.postcode, address.city || address.town || address.village || address.municipality || address.hamlet].filter(Boolean).join(" ");
        return [street, postalTown].filter(Boolean).join(", ") || result.display_name || null;
    }

    async function reverseGeocode(latitude, longitude) {
        const key = `${Number(latitude).toFixed(5)},${Number(longitude).toFixed(5)}`;
        const cachedAddress = await window.driveLogDb.getCachedAddress(key);
        if (cachedAddress) return cachedAddress;

        const wait = Math.max(0, 1100 - (Date.now() - lastGeocodeRequest));
        if (wait) await new Promise(resolve => setTimeout(resolve, wait));
        lastGeocodeRequest = Date.now();

        let response;
        try {
            const query = new URLSearchParams({
                format: "jsonv2",
                lat: String(latitude),
                lon: String(longitude),
                zoom: "18",
                addressdetails: "1"
            });
            response = await fetch(`https://nominatim.openstreetmap.org/reverse?${query}`, {
                headers: { "Accept-Language": "de" },
                cache: "no-store"
            });
        } catch {
            throw new Error("Die Adresse konnte offline nicht aufgelöst werden. Bitte gib sie manuell ein.");
        }
        if (!response.ok) throw new Error(`Adressauflösung fehlgeschlagen (HTTP ${response.status}). Bitte gib die Adresse manuell ein.`);

        const result = await response.json();
        const address = formatAddress(result);
        if (address) await window.driveLogDb.saveCachedAddress(key, address);
        return address;
    }

    function isIosStandaloneMismatch() {
        const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
        const standalone = navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
        return ios && !standalone;
    }

    window.driveLogGeo = { getCurrentLocation: currentPosition, reverseGeocode, isIosStandaloneMismatch };
})();
