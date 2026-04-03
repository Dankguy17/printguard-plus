const bootstrap = JSON.parse(document.getElementById('mainsail-bootstrap').textContent);
const cardsRoot = document.getElementById('mainsailCards');

const state = new Map();
for (const [cameraUuid, cameraState] of Object.entries(bootstrap.camera_states || {})) {
    state.set(cameraUuid, {
        camera: cameraState,
        printer: (bootstrap.printer_states || {})[cameraUuid] || null,
    });
}

function formatTemp(actual, target) {
    if (actual === null || actual === undefined) {
        return '-';
    }
    const targetText = target === null || target === undefined ? '' : ` / ${Math.round(target)}C`;
    return `${Math.round(actual)}C${targetText}`;
}

function detectionPill(cameraState) {
    if (cameraState.live_detection_running && cameraState.last_result === 'failure') {
        return { label: 'Failure Seen', className: 'bad' };
    }
    if (cameraState.live_detection_running) {
        return { label: 'Watching', className: 'good' };
    }
    return { label: 'Idle', className: 'warn' };
}

function printerPill(printerState) {
    const raw = printerState?.jobInfoResponse?.state || printerState?.connection_state || 'Offline';
    const text = String(raw);
    const normalized = text.toLowerCase();
    if (normalized.includes('print')) {
        return { label: text, className: 'good' };
    }
    if (normalized.includes('pause')) {
        return { label: text, className: 'warn' };
    }
    if (normalized.includes('error') || normalized.includes('shutdown') || normalized.includes('offline')) {
        return { label: text, className: 'bad' };
    }
    return { label: text, className: 'warn' };
}

function render() {
    const cards = [];
    for (const [cameraUuid, item] of state.entries()) {
        const cameraState = item.camera || {};
        const printerState = item.printer || {};
        const detection = detectionPill(cameraState);
        const printer = printerPill(printerState);
        const progress = printerState?.jobInfoResponse?.progress?.completion;
        const feedUrl = `/camera/feed/${cameraUuid}`;
        cards.push(`
            <article class="panel-card">
                <img src="${feedUrl}" alt="${cameraState.nickname || cameraUuid}">
                <div class="panel-card-body">
                    <div class="panel-card-title">
                        <h2>${cameraState.nickname || cameraUuid}</h2>
                        <span class="pill ${detection.className}">${detection.label}</span>
                    </div>
                    <div class="meta">${printerState?.printer_name || 'No linked printer'}${printerState?.printer_type ? ` • ${printerState.printer_type}` : ''}</div>
                    <div class="metrics">
                        <div class="metric">
                            <span class="metric-label">Printer</span>
                            <span class="metric-value"><span class="pill ${printer.className}">${printer.label}</span></span>
                        </div>
                        <div class="metric">
                            <span class="metric-label">Progress</span>
                            <span class="metric-value">${progress !== null && progress !== undefined ? `${progress.toFixed(1)}%` : '-'}</span>
                        </div>
                        <div class="metric">
                            <span class="metric-label">Nozzle</span>
                            <span class="metric-value">${formatTemp(printerState?.temperatureReading?.nozzle_actual, printerState?.temperatureReading?.nozzle_target)}</span>
                        </div>
                        <div class="metric">
                            <span class="metric-label">Bed</span>
                            <span class="metric-value">${formatTemp(printerState?.temperatureReading?.bed_actual, printerState?.temperatureReading?.bed_target)}</span>
                        </div>
                    </div>
                    <div class="meta">Last detection: ${cameraState.last_result || '-'}${cameraState.last_time ? ` • ${new Date(cameraState.last_time * 1000).toLocaleTimeString()}` : ''}</div>
                </div>
            </article>
        `);
    }
    cardsRoot.innerHTML = cards.join('');
}

document.addEventListener('cameraStateUpdated', (event) => {
    const detail = event.detail;
    if (!detail?.camera_uuid || !state.has(detail.camera_uuid)) {
        return;
    }
    state.set(detail.camera_uuid, {
        ...state.get(detail.camera_uuid),
        camera: {
            ...state.get(detail.camera_uuid).camera,
            ...detail,
        },
    });
    render();
});

document.addEventListener('printerStateUpdated', (event) => {
    const detail = event.detail;
    if (!detail?.camera_uuid || !state.has(detail.camera_uuid)) {
        return;
    }
    state.set(detail.camera_uuid, {
        ...state.get(detail.camera_uuid),
        printer: detail,
    });
    render();
});

render();
