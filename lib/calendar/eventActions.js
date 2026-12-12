// Az admin / naptár hook (app/useCalendar.js) műveletei: események: kép, mentés, szerkesztés, másolás, törlés, sorozat.
// Saját hook: a useCalendar a végén hívja (a ctx a hook állapota és közös függvényei, név szerint); a viselkedés a régi hookéval azonos.
import { getGameColor } from "@/lib/gameConfig";
import { resolveAttendance } from "@/lib/attendance";
import { canManageStore as userCanManageStore } from "@/lib/permissions";
import { sanitizeEventType, getEventType } from "@/lib/eventTypes";
import { findHostConflicts } from "@/lib/hostConflicts";
import { getOpeningHoursWarning } from "@/lib/storeHours";
import { budapestDateTime } from "@/lib/eventDates";
import { seriesMembers, seriesChanges } from "@/lib/series";

export function useEventActions({ tournaments, userRole, allowedCategories, allowedStores, features, serverOffsetRef, staffList, setIsEventModalOpen, setIsExternalForm, editingEventId, setEditingEventId, setEditingSeries, setIsCopyingEvent, setIsUploading, eventForm, messageApi, modalApi, fetchData, postAction, eligibleHosts, formatEventDate, setBulkTarget, canBulk }) {
  const handleImageUpload = async (info, targetForm) => {
    const file = info.file.originFileObj || info.file; if (!file) return;
    setIsUploading(true);
    try {
      // A böngésző tömöríti (a telefonos fotó is 4 MB alá kerül, a HEIC JPEG lesz), mint a weboldal képfeltöltéseinél
      let image = file;
      try { const { compressImage } = await import('@/weblap/lib/compressImage'); image = await compressImage(file); } catch (err) { messageApi.error(err.message); setIsUploading(false); return; }
      const formData = new FormData(); formData.append('image', image);
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (data.success) { targetForm.setFieldsValue({ imageUrl: data.url }); messageApi.success('Kép feltöltve!'); } 
      else { messageApi.error(`Hiba: ${data.error}`); }
    } catch { messageApi.error('Hálózati hiba a feltöltésnél.'); }
    setIsUploading(false);
  };

  // A jelenlegi időpont a szerver órája szerint, magyar helyi időben ("YYYY-MM-DDTHH:mm"), a gép órájától függetlenül

  // A jelenlegi időpont a szerver órája szerint, magyar helyi időben ("YYYY-MM-DDTHH:mm"), a gép órájától függetlenül
  const serverNow = () => budapestDateTime(Date.now() + serverOffsetRef.current);

  const saveEvent = async (values) => {
    const formValues = values || eventForm.getFieldsValue();
    // Az űrlapon nem szereplő mezők (kép, egyedi szín) szerkesztéskor a meglévő eseményből maradnak meg
    const existing = editingEventId ? tournaments.find(t => String(t._id || t.id) === String(editingEventId)) : null;
    try {
      const eventColor = getGameColor({
        category: formValues.category,
        name: formValues.name,
        game: formValues.game,
        color: formValues.category === 'Egyéb' ? (formValues.color ?? existing?.color) : undefined,
      });

      const { isOpenAttendance, max_players: resolvedMaxPlayers } = resolveAttendance(formValues.max_players, formValues.isOpenAttendance);
      const payload = { 
        ...formValues, 
        max_players: resolvedMaxPlayers, 
        external_url: isOpenAttendance ? "" : (formValues.external_url || ""), 
        imageUrl: formValues.imageUrl || existing?.imageUrl || "",
        isExternalEvent: isOpenAttendance ? false : !!formValues.external_url,
        isOpenAttendance,
        isFeatured: !!formValues.isFeatured,
        decklistEnabled: !!formValues.decklistEnabled,
        eventType: sanitizeEventType(formValues.eventType),
        hosts: Array.isArray(formValues.hosts) ? formValues.hosts : [],
        color: eventColor 
      };
      
      // Mentés előtti figyelmeztetések (a mentést nem tiltják, csak rákérdezünk):
      // - nyitvatartás: nyitás előtt / nyitás után 30 percen belül / zárás után / zárva tartó napon kezdődik.
      //   Szerkesztéskor csak akkor, ha az időpont vagy a helyszín változott, hogy a régi eseményeknél ne zavarjon.
      // - szervezői ütközés: ugyanaz a szervező egy időben másik eseményt is tart
      const timeChanged = !existing || existing.date !== payload.date || (existing.store || 'debrecen') !== (payload.store || 'debrecen');
      const hoursWarning = timeChanged ? getOpeningHoursWarning(payload.store, payload.date) : null;
      // Elmúlt időpont: a szerver ideje dönt (a gép rosszul beállított órája vagy időzónája nem számít)
      const pastWarning = timeChanged && payload.date && payload.date < serverNow() ? 'Ez az időpont már elmúlt.' : null;
      const conflicts = findHostConflicts(tournaments, { id: editingEventId, date: payload.date, hosts: payload.hosts });
      const warningCount = [hoursWarning, pastWarning, conflicts.length > 0].filter(Boolean).length;
      if (warningCount > 0) {
        const confirmed = await modalApi.confirm({
          title: warningCount > 1 ? 'Figyelmeztetések' : pastWarning ? 'Elmúlt időpont' : hoursWarning ? 'Nyitvatartáson kívüli időpont' : 'Szervezői ütközés',
          content: (
            <div>
              {pastWarning && <p>{pastWarning}</p>}
              {hoursWarning && <p>{hoursWarning}</p>}
              {conflicts.length > 0 && (
                <>
                  <p>Szervezői ütközés, ebben az időpontban már másik eseményt is tart:</p>
                  <ul style={{ paddingLeft: 18 }}>
                    {conflicts.map(({ hostId, event }) => (
                      <li key={`${hostId}-${event._id || event.id}`}><b>{(staffList.find(u => u.id === hostId)?.name || staffList.find(u => u.id === hostId)?.username) || 'Ismeretlen'}</b>: {event.name} ({formatEventDate(event.date)})</li>
                    ))}
                  </ul>
                </>
              )}
              <p>Mégis mented?</p>
            </div>
          ),
          okText: 'Mentés így is',
          cancelText: 'Vissza',
          okButtonProps: { style: { color: '#000', fontWeight: 'bold' } },
        });
        if (!confirmed) return;
      }

      // Ismétlődő esemény: a kiválasztott hatókörben a többi alkalomra is átvisszük, ami változott
      // (előbb ezeket, mert a sorozatot a még változatlan adatok alapján ismeri fel a szerver)
      const { seriesScope, ...eventPayload } = payload;
      let seriesUpdated = 0;
      if (existing && seriesScope && seriesScope !== 'one') {
        const { changes, time } = seriesChanges(existing, eventPayload);
        if (Object.keys(changes).length || time) {
          const res = await fetch('/api/actions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ actionType: 'EDIT_TOURNAMENT_SERIES', payload: { id: editingEventId, scope: seriesScope, changes, time } }),
          });
          const r = await res.json().catch(() => ({}));
          if (!res.ok || r.error) { messageApi.error(r.error || 'A sorozat többi alkalmát nem sikerült módosítani.'); return; }
          seriesUpdated = r.updated || 0;
          if (r.skipped) messageApi.warning(`${r.skipped} alkalom kimaradt, mert ahhoz nincs jogosultságod.`);
        }
      }

      const actionType = editingEventId ? 'EDIT_TOURNAMENT' : 'ADD_TOURNAMENT';
      const actionPayload = editingEventId ? { id: editingEventId, ...eventPayload } : eventPayload;
      const response = await fetch('/api/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actionType, payload: actionPayload }),
      });
      const result = await response.json();
      if (result.error || !response.ok) {
        messageApi.error(result.error || 'Mentés sikertelen.');
        return;
      }
      messageApi.success(editingEventId ? (seriesUpdated ? `Frissítve: ez és további ${seriesUpdated} alkalom.` : 'Frissítve!') : 'Létrehozva!');
      
      setIsEventModalOpen(false); eventForm.resetFields(); setEditingEventId(null); setIsExternalForm(false); 
      fetchData(true); 
      // változott az időpont, és van kinek szólni (jelentkező, várólistás, mentő): felajánljuk a tömeges üzenetet (lib/eventBulk.js)
      const people = (existing?.current_players || 0) + (existing?.queue_count || 0) + (existing?.saved_count || 0);
      if (existing && canBulk && setBulkTarget && existing.date !== eventPayload.date && people > 0 && String(eventPayload.date) > serverNow()) {
        modalApi.confirm({
          title: 'Szólsz a résztvevőknek?',
          content: 'Változott az esemény időpontja. Írd meg nekik az új időpontot e-mailben vagy telefonos értesítésben.',
          okText: 'Üzenetet írok', cancelText: 'Most nem',
          onOk: () => setBulkTarget({ event: { ...existing, ...eventPayload, _id: existing._id, id: existing.id }, template: 'idopont' }),
        });
      }
    } catch {
      messageApi.error('Nem sikerült menteni az eseményt.');
    }
  };

  // Az űrlap mezői egy meglévő eseményből (szerkesztéshez és másoláshoz)

  // Az űrlap mezői egy meglévő eseményből (szerkesztéshez és másoláshoz)
  const eventFormValues = (evt) => ({
    name: evt.name, store: evt.store || 'debrecen', category: evt.category, date: evt.date,
    max_players: evt.isOpenAttendance ? undefined : (evt.max_players || 8), external_url: evt.external_url || '', description: evt.description || '',
    isFeatured: !!evt.isFeatured, isOpenAttendance: !!evt.isOpenAttendance, eventType: getEventType(evt), decklistEnabled: !!evt.decklistEnabled,
    reservedSeats: evt.reservedSeats || undefined,
    prereleaseGroup: evt.prereleaseGroup || '', price: evt.price ?? undefined,
    hosts: (evt.hosts || []).map(String).filter(id => eligibleHosts(evt.category, evt.store).some(u => u.id === id)),
  });

  const openEditEvent = (evt) => {
    eventForm.resetFields();
    eventForm.setFieldsValue({ ...eventFormValues(evt), seriesScope: 'one' });
    setEditingSeries(findSeries(evt));
    setEditingEventId(String(evt._id || evt.id)); setIsCopyingEvent(false); setIsExternalForm(!!evt.external_url); setIsEventModalOpen(true);
  };

  // Másolás: ugyanazokkal az adatokkal új esemény, csak az időpontot kell megadni
  // Új eseménynél előre kitölthető bolt: a kért bolt, ha kezelheti; ha csak egy boltot kezel, akkor az

  // Másolás: ugyanazokkal az adatokkal új esemény, csak az időpontot kell megadni
  // Új eseménynél előre kitölthető bolt: a kért bolt, ha kezelheti; ha csak egy boltot kezel, akkor az
  const defaultStoreFor = (store) => {
    const current = { role: userRole, allowedCategories, allowedStores, features };
    if (store && userCanManageStore(current, store)) return store;
    return Array.isArray(allowedStores) && allowedStores.length === 1 && userRole !== 'owner' ? allowedStores[0] : undefined;
  };

  const openCopyEvent = (evt) => {
    eventForm.resetFields();
    eventForm.setFieldsValue({ ...eventFormValues(evt), store: defaultStoreFor(evt.store || 'debrecen'), date: undefined });
    setEditingEventId(null); setIsCopyingEvent(true); setIsExternalForm(!!evt.external_url); setIsEventModalOpen(true);
  };

  const handleDeleteTournament = async (tournamentId) => { 
     if (!(await postAction('DELETE_TOURNAMENT', { tournamentId: String(tournamentId), id: String(tournamentId) }))) return;
     messageApi.success("Esemény törölve."); 
     fetchData(true); 
   };

  // A szerkesztett esemény sorozatának jövőbeli alkalmai (legalább kettő kell, hogy sorozatnak számítson);
  // a szerkesztés megnyitásakor számoljuk ki

  // A szerkesztett esemény sorozatának jövőbeli alkalmai (legalább kettő kell, hogy sorozatnak számítson);
  // a szerkesztés megnyitásakor számoljuk ki
  const findSeries = (evt) => {
    const today = serverNow().slice(0, 10);
    const all = seriesMembers(tournaments, evt, 'all', today);
    return all.length < 2 ? null : { all, following: seriesMembers(tournaments, evt, 'following', today) };
  };

  const handleDeleteSeries = async (scope) => {
    const res = await postAction('DELETE_TOURNAMENT_SERIES', { id: editingEventId, scope });
    if (!res) return;
    messageApi.success(`${res.deleted} alkalom törölve.${res.skipped ? ` ${res.skipped} kimaradt (nincs jogosultság).` : ''}`);
    setIsEventModalOpen(false); eventForm.resetFields(); setEditingEventId(null); setEditingSeries(null);
    fetchData(true);
  };

  return { handleImageUpload, serverNow, saveEvent, eventFormValues, openEditEvent, defaultStoreFor, openCopyEvent, handleDeleteTournament, findSeries, handleDeleteSeries };
}
