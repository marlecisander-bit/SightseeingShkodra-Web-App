window.adminMapData = {
    layerGroup: null,
    selectedLayer: null,
    currentVersionId: null,
    currentStatus: null,
    changeRevision: 0,
    hasChanges: false
};

function adminGetMap() {
    return window.app && window.app.getMap ? window.app.getMap() : window.map;
}

function adminMarkChanged() {
    window.adminMapData.changeRevision += 1;
    window.adminMapData.hasChanges = true;
    if (window.app && window.app.state) window.app.state.unpublishedChanges = 1;
    const count = document.getElementById('unpublished-count');
    if (count) {
        count.textContent = '1';
        count.hidden = false;
    }
}

function adminFeatureProperties(layer) {
    layer.feature = layer.feature || { type: 'Feature', properties: {} };
    layer.feature.properties = layer.feature.properties || {};
    return layer.feature.properties;
}

function adminRouteStyle(properties) {
    const styles = { dashed: '12 8', dotted: '2 8' };
    return {
        color: properties.color || '#d90000',
        weight: Number(properties.weight) || 6,
        dashArray: styles[properties.lineStyle] || null,
        opacity: properties.active === false ? 0.45 : 0.92,
        lineCap: 'round',
        lineJoin: 'round'
    };
}

function adminPointIcon(properties) {
    const isPoi = properties.pointType === 'poi';
    if (!isPoi) return window.stopDesign.icon(properties);
    const sticker = isPoi ? window.mapContentSafety.pngSticker(properties.sticker) : '';
    const label = isPoi ? '•' : String(properties.stopNumber || 'S');
    const className = isPoi ? 'admin-poi-marker' : 'admin-stop-marker';
    return L.divIcon({
        className: '',
        html: sticker
            ? '<div class="admin-poi-sticker"><img src="' + sticker + '" alt=""></div>'
            : '<div class="' + className + '">' + window.mapContentSafety.escape(label) + '</div>',
        iconSize: isPoi && sticker ? [58, 58] : (isPoi ? [28, 28] : [38, 38]),
        iconAnchor: isPoi && sticker ? [29, 29] : (isPoi ? [14, 14] : [19, 19])
    });
}

function adminSelectLayer(layer) {
    if (!layer) return;

    const previousLayer = window.adminMapData.selectedLayer;
    if(previousLayer&&previousLayer!==layer&&window.adminWorkflow?.formDirty){window.app.helpers.showToast("Apply the open editor changes or use Close before selecting another object.");return;}
    if (previousLayer && previousLayer !== layer) {
        if (previousLayer instanceof L.Marker && previousLayer.dragging && previousLayer.dragging.enabled()) {
            previousLayer.dragging.disable();
        }
        if (
            previousLayer.pm &&
            previousLayer.pm.layerDragEnabled &&
            previousLayer.pm.layerDragEnabled()
        ) {
            previousLayer.pm.disableLayerDrag();
        }
        adminSetLayerSelected(previousLayer, false);
    }

    window.adminMapData.selectedLayer = layer;
    adminSetLayerSelected(layer, true);

    const workspace = document.getElementById('workspace');
    if (workspace) workspace.classList.add('editor-open');

    const feature = layer.feature || {};
    const properties = feature.properties || {};
    const geometryType = feature.geometry ? feature.geometry.type : '';

    if (geometryType === 'Point' || layer instanceof L.Marker) {
        document.getElementById('point-type').value = properties.pointType || 'stop';
        document.getElementById('point-name').value = properties.name || '';
        document.getElementById('stop-number').value = properties.stopNumber || '';
        const appearance = window.stopDesign.resolve(properties);
        document.getElementById('stop-photo-url').value = appearance.photoUrl;
        document.getElementById('stop-color').value = appearance.color;
        document.getElementById('poi-category').value = properties.category || 'attraction';
        const stickerInput = document.getElementById('poi-sticker-file');
        const stickerPreview = document.getElementById('poi-sticker-preview');
        const sticker = typeof properties.sticker === 'string' ? properties.sticker : '';
        stickerInput.value = '';
        stickerInput.dataset.sticker = sticker;
        stickerPreview.innerHTML = '';
        if (sticker) {
            const stickerImage = document.createElement('img');
            stickerImage.src = sticker;
            stickerImage.alt = 'Selected POI sticker';
            stickerPreview.appendChild(stickerImage);
        } else {
            const stickerEmpty = document.createElement('span');
            stickerEmpty.textContent = 'No sticker';
            stickerPreview.appendChild(stickerEmpty);
        }
        document.getElementById('visit-time').value = properties.visitTime || '';
        document.getElementById('point-description').value = properties.description || '';
        document.getElementById('point-active').checked = properties.active !== false;
        window.app.actions.updatePointForm();
        document.getElementById('point-editor').style.display = 'block';
        document.getElementById('route-editor').style.display = 'none';
    } else {
        document.getElementById('route-name').value = properties.name || 'Sightseeing Shkodra Route';
        document.getElementById('route-color').value = properties.color || '#d90000';
        document.getElementById('route-weight').value = Number(properties.weight) || 6;
        document.getElementById('route-style').value = properties.lineStyle || 'solid';
        document.getElementById('route-direction').value = properties.directionMode || 'oneway';
        document.getElementById('route-active').checked = properties.active !== false;
        document.getElementById('point-editor').style.display = 'none';
        document.getElementById('route-editor').style.display = 'block';
        adminRenderStopSequence(properties.stopSequence || []);
    }
}

function adminSetLayerSelected(layer, selected) {
    if (!layer) return;

    if (layer instanceof L.Marker && layer.getElement()) {
        layer.getElement().classList.toggle('admin-layer-selected', selected);
        if (selected && layer.setZIndexOffset) layer.setZIndexOffset(1000);
        if (!selected && layer.setZIndexOffset) layer.setZIndexOffset(0);
        return;
    }

    if (layer.setStyle) {
        const properties = adminFeatureProperties(layer);
        const style = adminRouteStyle(properties);
        if (selected) {
            style.weight = style.weight + 3;
            style.opacity = 1;
        }
        layer.setStyle(style);
        if (selected && layer.bringToFront) layer.bringToFront();
    }
}

function adminAttachLayer(layer, targetGroup) {
    layer.on('click', function() { adminSelectLayer(layer); });
    layer.on('pm:edit', adminMarkChanged);
    layer.on('pm:dragend', adminMarkChanged);
    if (layer instanceof L.Marker) {
        layer.setIcon(adminPointIcon(adminFeatureProperties(layer)));
    }
    (targetGroup || window.adminMapData.layerGroup).addLayer(layer);
}

function adminRenderMapData(data) {
    const map = adminGetMap();
    if (!map) return;
    const previousGroup = window.adminMapData.layerGroup;
    const stagedGroup = L.featureGroup();

    if (!data || !Array.isArray(data.features)) {
        adminRefreshLists();
        return;
    }

    L.geoJSON(data, {
        pointToLayer: function(feature, latlng) {
            return L.marker(latlng, { icon: adminPointIcon(feature.properties || {}) });
        },
        style: function(feature) { return adminRouteStyle(feature.properties || {}); },
        onEachFeature: function(feature, layer) {
            layer.feature = feature;
            adminAttachLayer(layer, stagedGroup);
        }
    });

    try { stagedGroup.addTo(map); }
    catch (error) { map.removeLayer(stagedGroup); throw error; }
    if (previousGroup) map.removeLayer(previousGroup);
    window.adminMapData.layerGroup = stagedGroup;
    window.adminMapData.selectedLayer = null;
    adminRefreshLists();
    if (window.adminMapData.layerGroup.getLayers().length) {
        try { map.fitBounds(window.adminMapData.layerGroup.getBounds(), { padding: [40, 40] }); } catch {}
    }
}

async function adminRouteDraftRequest(data) {
    const response = await fetch(window.liveMapWorkspace.scopeDraftPath, {
        headers: { 'x-live-map-workspace': '1', ...(data ? { 'Content-Type': 'application/json' } : {}) },
        ...(data ? { method: 'POST', body: JSON.stringify(data) } : {}),
    });
    const result = await response.json();
    if (!response.ok || result.error) throw new Error(result.error || 'The route request could not be completed.');
    return result;
}

function adminSeasonRouteLink(version) {
    const link = document.getElementById('native-season-route');
    if (!link) return;
    const url = new URL(link.href);
    url.searchParams.set('route', version);
    link.href = url.href;
}

function adminRouteDraftKey() {
    return 'shkodra-route-draft:' + window.liveMapWorkspace.workspaceProjectId + ':' +
        window.liveMapWorkspace.editorUserId + ':' + window.liveMapWorkspace.routeVersion;
}

function adminReadBrowserDraft() {
    try {
        const raw = localStorage.getItem(adminRouteDraftKey());
        const data = JSON.parse(raw);
        return data?.type === 'FeatureCollection' && Array.isArray(data.features) ? { raw, data } : null;
    } catch {
        return null;
    }
}

function adminAssignRouteProduct(data, version) {
    if (version !== 121) return;
    for (const feature of data.features) {
        if (feature.geometry.type === 'LineString' && feature.properties?.active !== false && !feature.properties?.productSlug) {
            feature.properties = { ...feature.properties, productSlug: 'hop-on-hop-off-daily-ticket' };
        }
    }
}

function adminOpenSelectedRoute() {
    const layer = adminGetAllLayers().find(item => item.feature?.geometry?.type === 'LineString' && item.feature.properties.active !== false);
    if (!layer) return;
    window.adminShell?.select('routes');
    adminSelectLayer(layer);
    requestAnimationFrame(() => {
        adminGetMap().invalidateSize();
        adminGetMap().fitBounds(window.adminMapData.layerGroup.getBounds(), { padding: [40, 40] });
    });
}

async function adminReadSelectedRoute() {
    const result = await adminRouteDraftRequest();
    const local = adminReadBrowserDraft();
    const data = (!result.sharedAvailable && local?.data) || result.shared?.map_data || result.source;
    adminAssignRouteProduct(data, window.liveMapWorkspace.routeVersion);
    return { data, sharedAvailable: result.sharedAvailable, revision: result.shared?.revision ?? null,
        draft: !!((!result.sharedAvailable && local) || result.shared), publishedVersion: result.shared?.published_version ?? null,
        browserDraft: result.sharedAvailable ? local : null, recoveredDraft: null };
}

document.addEventListener('DOMContentLoaded', function() {
    document.getElementById('restore-browser-route-draft')?.addEventListener('click', function() {
        const state = window.app.state;
        const workflow = window.adminWorkflow;
        const route = workflow.scopedRoute;
        if (!route?.browserDraft || state.mapLoadInFlight || state.mapSaveInFlight || !state.loadedMapProjectId) return;
        const prompt = workflow.hasUnsaved()
            ? 'Replace unsaved edits in this editor with the browser draft? The shared draft stays unchanged until you save.'
            : 'Load the browser draft for review? The shared draft stays unchanged until you save.';
        if (!window.confirm(prompt)) return;
        const recovery = adminReadBrowserDraft();
        if (!recovery) return window.app.helpers.showToast('The browser draft is no longer available.');
        adminAssignRouteProduct(recovery.data, window.liveMapWorkspace.routeVersion);
        adminRenderMapData(recovery.data);
        workflow.applied();
        route.recoveredDraft = recovery;
        this.hidden = true;
        document.getElementById('publish-button').disabled = true;
        adminMarkChanged();
        adminOpenSelectedRoute();
        window.app.helpers.showToast('Browser draft restored for review. Save Draft to update the shared draft.');
    });
});

let adminMapRequest = 0;
async function adminLoadLatestMap() {
    if (!window.app.state.currentUser || !window.app.state.currentProject) return;
    const request = ++adminMapRequest;
    window.app.state.loadedMapProjectId = undefined;
    window.app.state.mapLoadInFlight = true;
    const projectId = window.appConfig.projectId;
    const userId = window.app.state.currentUser.id;
    const client = window.app.supabase.getClient();
    window.app.helpers.setLoading(true, 'Loading your saved map...');
    try {
        if (window.liveMapWorkspace?.scopeDraftPath) {
            const scoped = await adminReadSelectedRoute();
            if (request !== adminMapRequest || projectId !== window.appConfig.projectId || userId !== window.app.state.currentUser?.id) return;
            adminRenderMapData(scoped.data);
            const version = window.liveMapWorkspace.routeVersion;
            window.adminWorkflow.loaded({ id: version, map_data: scoped.data }, null, null);
            window.adminWorkflow.savedData = JSON.parse(JSON.stringify(adminBuildFeatureCollection()));
            window.adminWorkflow.scopedRoute = scoped;
            window.app.state.loadedMapProjectId = projectId;
            window.adminMapData.hasChanges = false;
            window.app.state.unpublishedChanges = 0;
            document.getElementById('last-published').textContent = '#' + version;
            document.getElementById('last-saved-draft').textContent = scoped.draft ? (scoped.sharedAvailable ? 'Shared draft' : 'Saved in this browser') : 'No saved draft';
            document.getElementById('publish-button').disabled = !scoped.sharedAvailable || !!scoped.publishedVersion;
            if (scoped.publishedVersion) adminSeasonRouteLink(scoped.publishedVersion);
            if (!scoped.sharedAvailable) document.getElementById('editor-feedback').textContent = 'Shared drafts are unavailable. Save Draft keeps changes in this browser.';
            document.getElementById('restore-browser-route-draft').hidden = !scoped.browserDraft;
            if (scoped.browserDraft) {
                document.getElementById('editor-feedback').textContent = 'A browser draft is available to restore.';
                window.adminShell?.select('routes');
            } else {
                adminOpenSelectedRoute();
            }
            return;
        }
        let query = client.from('map_versions').select('id,status,map_data,published_at,created_at');
        if (projectId) query = query.eq('project_id', projectId);
        const result = await query.order('id', { ascending: false }).limit(1).maybeSingle();
        if (request !== adminMapRequest || projectId !== window.appConfig.projectId || userId !== window.app.state.currentUser?.id) return;
        if (result.error) throw result.error;
        const versions = () => client.from('map_versions')
            .select('id,status,published_at,created_at').eq('project_id', projectId);
        const [publishedResult, draftResult] = await Promise.all([
            versions().eq('status', 'published').order('published_at', { ascending: false, nullsFirst: false })
                .order('id', { ascending: false }).limit(1).maybeSingle(),
            versions().eq('status', 'draft').order('id', { ascending: false }).limit(1).maybeSingle(),
        ]);
        if (publishedResult.error || draftResult.error) throw publishedResult.error || draftResult.error;
        const headResult = await versions().order('id', { ascending: false }).limit(1).maybeSingle();
        if (headResult.error) throw headResult.error;
        if (request !== adminMapRequest || projectId !== window.appConfig.projectId || userId !== window.app.state.currentUser?.id) return;

        // A staged publication is the editor head even when an older dated version is the public default.
        const published = publishedResult.data;
        const draft = draftResult.data;
        if (String(headResult.data?.id ?? '') !== String(result.data?.id ?? '')) {
            throw new Error('Map changed while loading. Reload before editing.');
        }
        adminRenderMapData(result.data?.map_data || { type: 'FeatureCollection', features: [] });
        window.adminWorkflow.loaded(result.data,published,draft);
        // Checkpoint Leaflet serialization so loading defaults does not count as an edit.
        window.adminWorkflow.savedData=JSON.parse(JSON.stringify(adminBuildFeatureCollection()));
        window.adminMapData.changeRevision += 1;
        window.app.state.loadedMapProjectId = projectId;
        window.adminMapData.currentVersionId = result.data?.id || null;
        window.adminMapData.currentStatus = result.data?.status || null;
        window.adminMapData.hasChanges = false;
        window.app.state.unpublishedChanges = 0;
        window.app.helpers.showToast(result.data ? 'Saved map loaded' : 'No saved map found');
    } catch (error) {
        if (request === adminMapRequest) window.app.helpers.showToast('Could not load saved map: ' + error.message);
    } finally {
        if (request === adminMapRequest) { window.app.state.mapLoadInFlight = false; window.app.helpers.setLoading(false); }
    }
}

document.addEventListener('adminsessionended', function() {
    adminMapRequest++;
    window.app.state.mapLoadInFlight = false;
    window.app.helpers.setLoading(false);
});

document.addEventListener('projectchange', function() {
    window.app.projectLoadPromise = adminLoadLatestMap();
});
window.addEventListener('beforeunload', function(event) {
    if (window.adminMapData.hasChanges || window.adminWorkflow?.formDirty || window.app.state.mapSaveInFlight) { event.preventDefault(); event.returnValue = ''; }
});

function adminGetAllLayers() {
    return window.adminMapData.layerGroup ? window.adminMapData.layerGroup.getLayers() : [];
}

function adminGetAllStops() {
    return adminGetAllLayers().filter(function(layer) {
        return adminFeatureProperties(layer).pointType === 'stop';
    });
}

function adminBuildFeatureCollection() {
    const features = adminGetAllLayers().map(function(layer) {
        const feature = layer.toGeoJSON();
        feature.properties = Object.assign({}, adminFeatureProperties(layer));
        return feature;
    });
    return { type: 'FeatureCollection', features: features };
}

function adminRefreshLists() {
    const lists = { stop: document.getElementById('stop-list'), poi: document.getElementById('poi-list'), route: document.getElementById('route-list') };
    Object.keys(lists).forEach(function(key) { if (lists[key]) lists[key].innerHTML = ''; });

    adminGetAllLayers().forEach(function(layer) {
        const p = adminFeatureProperties(layer);
        const type = layer instanceof L.Marker ? (p.pointType || 'stop') : 'route';
        const container = lists[type];
        if (!container) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'admin-object-list-item';
        button.textContent = type === 'stop' ? (p.stopNumber || '?') + '. ' + (p.name || 'Unnamed stop') : (p.name || (type === 'poi' ? 'Unnamed POI' : 'Unnamed route'));
        button.addEventListener('click', function() {
            adminSelectLayer(layer);
            if (layer.getLatLng) adminGetMap().panTo(layer.getLatLng());
        });
        container.appendChild(button);
    });
}

function adminRenderStopSequence(sequence) {
    const list = document.getElementById('stop-sequence-list');
    const select = document.getElementById('sequence-stop-select');
    if (list) list.innerHTML = '';
    if (select) select.innerHTML = '';
    const stops = adminGetAllStops();
    stops.forEach(function(layer) {
        const p = adminFeatureProperties(layer);
        const option = document.createElement('option');
        option.value = p.objectId;
        option.textContent = p.stopNumber ? p.stopNumber + '. ' + (p.name || 'Unnamed stop') : p.name || 'Unnamed stop';
        if (select) select.appendChild(option);
    });
    (sequence || []).forEach(function(id, index) {
        const stop = stops.find(function(layer) { return adminFeatureProperties(layer).objectId === id; });
        const row = document.createElement('li');
        row.className = 'sequence-item';
        const number = document.createElement('span');
        number.className = 'sequence-number';
        number.setAttribute('aria-hidden', 'true');
        number.textContent = (index + 1) + '.';
        const name = document.createElement('span');
        name.className = 'sequence-name';
        name.textContent = stop ? adminFeatureProperties(stop).name || 'Unnamed stop' : 'Unavailable stop';
        row.append(number, name);
        if (list) list.appendChild(row);
    });
}

document.addEventListener('DOMContentLoaded', function() {
    const map = adminGetMap();
    if (!map) return;
    window.adminMapData.layerGroup = L.featureGroup().addTo(map);
    map.on('click', function() {
        const workspace = document.getElementById('workspace');
        if (!workspace || !workspace.classList.contains('context-open')) return;
        const activeNavigationButton = document.querySelector('.app-nav-button.active');
        if (activeNavigationButton) activeNavigationButton.click();
    });
    map.on('pm:create', function(event) {
        const layer = event.layer;
        const pointType = window.app.getCurrentPointType ? window.app.getCurrentPointType() : 'stop';
        layer.feature = { type: 'Feature', properties: {
            objectId: window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : 'object-' + Date.now(),
            objectType: layer instanceof L.Marker ? 'point' : 'route',
            pointType: layer instanceof L.Marker ? pointType : undefined,
            active: true
        }};
        adminAttachLayer(layer);
        adminSelectLayer(layer);
        adminMarkChanged();
        adminRefreshLists();
    });
});
