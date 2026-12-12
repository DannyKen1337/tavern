"use client";
import { useState, useEffect, useRef } from "react";
import { rememberWelcomeName } from '@/lib/displayName';
import { resetLoginDice } from '@/lib/loaderGate';
import { message, Form, Modal } from "antd";
import { getGameColor } from "@/lib/gameConfig";
import { canManageEvent, canManageCategory, canManageStore as userCanManageStore, hasFeature as userHasFeature, canPrerelease as userCanPrerelease } from "@/lib/permissions";
import useLiveRefresh from "@/lib/useLiveRefresh";
import useLiveVersion from "@/lib/useLiveVersion";
import { useBookingActions } from '@/lib/calendar/bookingActions';
import { useSystemActions } from '@/lib/calendar/systemActions';
import { useUserActions } from '@/lib/calendar/userActions';
import { useEventActions } from '@/lib/calendar/eventActions';
import { useRegistrationActions } from '@/lib/calendar/registrationActions';

// eager: a nyilvános adat a munkamenet-ellenőrzéssel párhuzamosan töltődik (a nyilvános naptár így egy kéréssel
// hamarabb jelenik meg); ha kiderül, hogy szervező van belépve, az admin adat a háttérben váltja le
export const useCalendar = ({ eager = false } = {}) => {
  const [tournaments, setTournaments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState(null);
  const [sessionChecked, setSessionChecked] = useState(false); // lefutott-e már a munkamenet-ellenőrzés (eager módban kell)
  const [userName, setUserName] = useState("");
  const [userDisplayName, setUserDisplayName] = useState(""); // a teljes név, ha meg van adva (különben a felhasználónév)
  const [userEmail, setUserEmail] = useState("");
  const [userId, setUserId] = useState(null);
  const [allowedCategories, setAllowedCategories] = useState(null); // null = minden játék (lásd lib/permissions.js)
  const [allowedStores, setAllowedStores] = useState(null); // null = minden bolt
  const [features, setFeatures] = useState([]); // külön engedélyhez kötött modulok (előrendelés, liga)
  const [rgnData, setRgnData] = useState({ registrations: [], history: [] }); // Riftbound (külső oldalas) jelentkezők
  const [selectedRgnEventId, setSelectedRgnEventId] = useState(null);
  const [rgnSyncing, setRgnSyncing] = useState(false);
  // A szerver órája és a gép órája közti eltérés (ms): a "most" a szerver szerint, magyar időben számít
  const serverOffsetRef = useRef(0);
  const [lastSeenChangelog, setLastSeenChangelog] = useState(null); // az utoljára elolvasott újdonság (lib/changelog.js)
  const [usersList, setUsersList] = useState([]);
  const [staffList, setStaffList] = useState([]); // adminok és tulajdonosok: az esemény szervezőjének választhatók
  
  // A legutóbb választott helyszín. Szerveren null – ez nem okoz hidratálási eltérést, mert betöltés közben a helyszínt még semmi nem jeleníti meg.
  // Beágyazott (harmadik féltől származó) iframe-ben a böngésző letilthatja a localStorage-ot: ilyenkor kivételt dob
  const [selectedStore, setSelectedStore] = useState(() => {
    try { return typeof window !== 'undefined' ? localStorage.getItem('tavern_selected_store') : null; } catch { return null; }
  });
  
  const [logs, setLogs] = useState([]);
  const [blacklist, setBlacklist] = useState([]);
  const [isMaintenance, setIsMaintenance] = useState(false);
  // Napi telítettség (lib/occupancy.js): a beállítás és a kézi foglalások (adminnak), illetve a nyilvános összesítés
  const [occupancy, setOccupancy] = useState({ enabled: false, public: false, capacity: {} });
  const [bookings, setBookings] = useState([]);
  // Asztalfoglalás (lib/tableBookings.js): a kérések a jogosult adminnak, név nélküli időpontok a nyilvános naptárnak
  const [tableBookings, setTableBookings] = useState([]);
  // Szervezői üzenetek: { personalData (2. szint), send, replies, unread } (app/api/admin-data, lib/messages.js)
  const [messaging, setMessaging] = useState({ personalData: false, send: false, replies: false, unread: 0 });
  // tömeges üzenet egy esemény résztvevőinek (components/EventBulkMessage.jsx): { event, template? } | null
  const [bulkTarget, setBulkTarget] = useState(null);
  const [inbox, setInbox] = useState(null); // az új levelek száma (a „Beérkezett levelek” joggal): az admin felhívásához
  const [fetchedPublicTableBookings, setPublicTableBookings] = useState([]);
  // zárva napok (lib/storeClosures.js): a nyilvános adatból, a naptár fejléce és a figyelmeztetések használják
  const [publicClosures, setPublicClosures] = useState([]);
  const [publicOccupancy, setPublicOccupancy] = useState(null);
  const [isBlacklistModalOpen, setIsBlacklistModalOpen] = useState(false);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [isUsersModalOpen, setIsUsersModalOpen] = useState(false);
  const [isExternalForm, setIsExternalForm] = useState(false);
  const [editingEventId, setEditingEventId] = useState(null);
  const [editingSeries, setEditingSeries] = useState(null); // { all, following } – ismétlődő esemény szerkesztésekor
  const [isCopyingEvent, setIsCopyingEvent] = useState(false); // az űrlap egy meglévő esemény másolatát tartalmazza
  const [isUploading, setIsUploading] = useState(false);
  
  const [isEventDetailsModalOpen, setIsEventDetailsModalOpen] = useState(false);
  const [selectedEventDetails, setSelectedEventDetails] = useState(null);
  
  const [selectedEventToJoin, setSelectedEventToJoin] = useState(null);
  const [isUnsubscribeModalOpen, setIsUnsubscribeModalOpen] = useState(false);
  
  const [isAttendeesModalOpen, setIsAttendeesModalOpen] = useState(false);
  const [selectedEventIdForAttendees, setSelectedEventIdForAttendees] = useState(null);
  const [registrations, setRegistrations] = useState([]);
  const [attendanceStats, setAttendanceStats] = useState({}); // e-mail => { attended, noShow }

  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [selectedUserForPassword, setSelectedUserForPassword] = useState(null);
  const [isOwnPasswordModalOpen, setIsOwnPasswordModalOpen] = useState(false);
  const [canRegister, setCanRegister] = useState(false);
  const [isCreateUserModalOpen, setIsCreateUserModalOpen] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState(null);
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [togglingGateId, setTogglingGateId] = useState(null);
  const [isUnsubscribing, setIsUnsubscribing] = useState(false);
  
  const [passwordForm] = Form.useForm();
  const [ownPasswordForm] = Form.useForm();
  const [eventForm] = Form.useForm();
  const seriesScope = Form.useWatch('seriesScope', eventForm); // a mentés hatóköre ismétlődő eseménynél
  const [unsubscribeForm] = Form.useForm();
  const [authForm] = Form.useForm();
  const [blacklistForm] = Form.useForm();
  const [createUserForm] = Form.useForm();
  const [messageApi, messageHolder] = message.useMessage();
  const [modalApi, modalHolder] = Modal.useModal();
  const contextHolder = <>{messageHolder}{modalHolder}</>;

  // Munkamenet betöltése: bejelentkezve az admin, egyébként a nyilvános adatok töltődnek be.
  // Promise-lánc (nem async/await), hogy indításkor az effektből hívva se tűnjön szinkron állapotállításnak.
  const checkSession = () => fetch('/api/auth/session')
    .then((res) => res.json())
    .then((data) => {
      setSessionChecked(true);
      if (data.user) {
        setUserName(data.user.username);
        setUserDisplayName(data.user.displayName || data.user.username);
        // csak szervezőnél / tulajdonosnál: a következő betöltéskor az üdvözlő képernyő rögtön a nevét mutatja
        if (data.user.role === 'admin' || data.user.role === 'owner') rememberWelcomeName(data.user.displayName || data.user.username);
        setUserId(data.user.id ? String(data.user.id) : null);
        setUserEmail(data.user.email);
        setUserRole(data.user.role);
        setAllowedCategories(Array.isArray(data.user.allowedCategories) ? data.user.allowedCategories : null);
        setAllowedStores(Array.isArray(data.user.allowedStores) ? data.user.allowedStores : null);
        setFeatures(Array.isArray(data.user.features) ? data.user.features : []);
        setLastSeenChangelog(data.user.lastSeenChangelog || null);
        fetchAdminData(eager);
      } else if (!eager) {
        fetchPublicData(false);
      }
    })
    .catch(() => { setSessionChecked(true); if (!eager) fetchPublicData(false); });

  const handleSelectStore = (storeId) => {
    setSelectedStore(storeId);
    try {
      if (storeId) localStorage.setItem('tavern_selected_store', storeId);
      else localStorage.removeItem('tavern_selected_store');
    } catch {}
  };

  // version: az élő frissítés száma (/api/live); a CDN minden új számnál friss adatot ad, és azt mindenki megkapja
  const fetchPublicData = async (isBackground = false, version = 0) => {
    if (!isBackground) setLoading(true);
    try {
      // A Vercel CDN 15 mp-ig tárolja a választ (lib/publicCache.js); a saját írás utáni percben (tavern_friss süti,
      // proxy.js) egyedi címmel a friss adatot kéri
      const fresh = typeof document !== 'undefined' && /(?:^|;\s*)tavern_friss=/.test(document.cookie);
      const response = await fetch(fresh ? `/api/public-data?friss=${Date.now()}` : version ? `/api/public-data?v=${version}` : '/api/public-data');
      const data = await response.json();
      if (data.tournaments) {
        const coloredTournaments = data.tournaments.map(t => ({
          ...t,
          color: getGameColor(t)
        }));
        setTournaments(coloredTournaments);
      }
      if (typeof data.isMaintenance !== 'undefined') setIsMaintenance(data.isMaintenance);
      if ('occupancy' in data) setPublicOccupancy(data.occupancy || null);
      if (Array.isArray(data.tableBookings)) setPublicTableBookings(data.tableBookings);
      if (Array.isArray(data.closures)) setPublicClosures(data.closures);
      if (typeof data.serverTime === 'number') serverOffsetRef.current = data.serverTime - Date.now();
      if (data.error && !isBackground) messageApi.error('Nem sikerült betölteni az eseményeket.');
    } catch {
      if (!isBackground) messageApi.error('Hálózati hiba az események betöltésekor.');
    }
    if (!isBackground) setLoading(false);
  };

  // A még folyamatban lévő (vagy a lekérés indulása után befejezett) helyi jelölések rátétele a szerver adatára
  const pendingMarks = useRef(new Map()); // "<jelentkezés>:<mező>" => { id, field, value, doneAt }
  const withPendingMarks = (list, startedAt) => {
    if (!pendingMarks.current.size) return list;
    const marks = [];
    for (const [key, m] of pendingMarks.current) {
      if (m.doneAt && startedAt > m.doneAt) pendingMarks.current.delete(key); // ez a válasz már tartalmazza
      else marks.push(m);
    }
    if (!marks.length) return list;
    return list.map(r => {
      const mine = marks.filter(m => m.id === String(r._id || r.id));
      return mine.length ? mine.reduce((acc, m) => ({ ...acc, [m.field]: m.value ?? undefined }), r) : r;
    });
  };

  const fetchAdminData = async (isBackground = false) => {
    if (!isBackground) setLoading(true);
    const startedAt = Date.now(); // a helyben jelölt, még be nem érkezett változások ennél régebbi válaszban nincsenek benne
    try {
      const response = await fetch(`/api/admin-data?t=${Date.now()}`);
      if (response.status === 401) {
         setUserRole(null);
         fetchPublicData(isBackground);
         return;
      }
      const data = await response.json();
      if (data.tournaments) {
        const coloredTournaments = data.tournaments.map(t => ({
          ...t,
          color: getGameColor(t)
        }));
        setTournaments(coloredTournaments);
      }
      if (data.registrations) setRegistrations(withPendingMarks(data.registrations, startedAt));
      if (data.rgn) setRgnData(data.rgn);
      if (data.attendanceStats) setAttendanceStats(data.attendanceStats);
      if (data.users) setUsersList(data.users);
      if (data.staff) setStaffList(data.staff);
      if (data.logs) setLogs(data.logs);
      if (data.blacklist) setBlacklist(data.blacklist);
      if (typeof data.isMaintenance !== 'undefined') setIsMaintenance(data.isMaintenance);
      if (data.occupancy) setOccupancy(data.occupancy);
      if (Array.isArray(data.bookings)) setBookings(data.bookings);
      if (Array.isArray(data.tableBookings)) setTableBookings(data.tableBookings);
      if (Array.isArray(data.closures)) setPublicClosures(data.closures);
      if (data.messaging) setMessaging(data.messaging);
      if ('inbox' in data) setInbox(data.inbox);
      if (typeof data.serverTime === 'number') serverOffsetRef.current = data.serverTime - Date.now();
      if (data.error && !isBackground) messageApi.error(data.error);
    } catch {
      if (!isBackground) messageApi.error('Hálózati hiba az admin adatok betöltésekor.');
      fetchPublicData(isBackground);
    }
    if (!isBackground) setLoading(false);
  };

  // Indításkor: munkamenet és adatok betöltése (a függvények után, hogy deklarálva legyenek)
  useEffect(() => {
    if (eager) fetchPublicData(false);
    checkSession();
    fetch('/api/auth')
      .then((res) => res.json())
      .then((data) => setCanRegister(!!data.canRegister))
      .catch(() => setCanRegister(false));
  }, []);

  const fetchData = (isBackground = false, version = 0) => {
    if (userRole === 'admin' || userRole === 'owner') {
      return fetchAdminData(isBackground);
    }
    return fetchPublicData(isBackground, version);
  };

  // Élő frissítés: az új jelentkezések, események oldalfrissítés nélkül megjelennek.
  // Szervezőknek sűrűbben (jelentkezők, check-in), a látogatóknak ritkábban, hogy a szervert ne terhelje.
  const isStaffUser = userRole === 'admin' || userRole === 'owner';
  useLiveRefresh(() => fetchData(true), isStaffUser ? 10000 : 30000, !loading);
  // jelentkezés, leiratkozás, törlés vagy módosítás után pár másodpercen belül (lib/useLiveVersion.js)
  useLiveVersion((v) => fetchData(true, v), isStaffUser ? 3000 : 5000, !loading);

  // everywhere: a többi eszközön (telefon, másik gép) is kijelentkeztet
  const handleLogout = async (everywhere = false) => {
    await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ everywhere: everywhere === true }) });
    rememberWelcomeName(""); resetLoginDice(); setUserRole(null); setUserName(""); setUserDisplayName(""); setUserEmail(""); setUserId(null); setAllowedCategories(null); setAllowedStores(null); setFeatures([]);
    fetchPublicData(false);
  };

  const handleAuthSubmit = async (values) => {
    const action = isRegistering ? 'register' : 'login';
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...values }) });
      const data = await response.json();
      if (data.error) messageApi.error(data.error);
      else if (action === 'login' && data.mustChangePassword) {
        messageApi.info('Első belépés: az ideiglenes jelszó lecseréléséhez használd az /admin oldalt.');
      } else if (action === 'login') {
        messageApi.success(`Üdvözlünk, ${data.user.username}!`);
        setIsAuthModalOpen(false); authForm.resetFields();
        checkSession(); // a játék-jogosultságokat is betölti
      } else {
        messageApi.success('Sikeres regisztráció! Most jelentkezz be.');
        setIsRegistering(false);
        authForm.resetFields();
      }
    } catch { messageApi.error("Szerver hiba történt."); }
  };

  // Admin művelet küldése; hiba esetén üzenetet mutat és null-t ad vissza, így sikert csak valódi siker után jelzünk
  const postAction = async (actionType, payload) => {
    try {
      const response = await fetch('/api/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType, payload }) });
      let result = null;
      try { result = await response.json(); } catch { result = null; }
      if (!response.ok || !result || result.error) {
        messageApi.error((result && result.error) || 'A művelet nem sikerült.');
        return null;
      }
      return result;
    } catch {
      messageApi.error('Hálózati hiba történt.');
      return null;
    }
  };

  

  const publicTableBookings = isStaffUser ? bookings.filter(b => b.tableBookingId) : fetchedPublicTableBookings;
  const currentUser = { role: userRole, allowedCategories, allowedStores, features };
  const canManageStore = (store) => userCanManageStore(currentUser, store);
  const hasFeature = (feature) => userHasFeature(currentUser, feature);
  const canPrerelease = userCanPrerelease(currentUser); // Pokémon prerelease (lib/prerelease.js)
  const canManage = (evt) => canManageEvent(currentUser, evt);
  const canManageGame = (category) => canManageCategory(currentUser, category);
  // Az esemény szervezőjének választható adminok: akik az adott játékot kezelhetik
  // Azok a szervezők, akik az adott játékú (és boltú) eseményt kezelhetik
  const eligibleHosts = (category, store) => staffList.filter(u => canManageEvent(u, { category, store }));
  // Az eseményt tartó szervezők neve (a közben törölt fiókok kimaradnak)
  const hostNames = (evt) => (Array.isArray(evt?.hosts) ? evt.hosts : []).map(id => (staffList.find(u => u.id === String(id))?.name || staffList.find(u => u.id === String(id))?.username)).filter(Boolean);

  const formatEventDate = (dateString) => {
    if (!dateString) return "Hamarosan"; 
    const d = new Date(dateString); if (isNaN(d.getTime())) return dateString; 
    return (d.toLocaleDateString('hu-HU', { month: 'short', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' })).replace(/^\w/, c => c.toUpperCase());
  };

  // a műveletek témánként a lib/calendar/ mappában (2026-12-01); a hook végén jönnek létre, amikor már minden állapot és
  // segédfüggvény megvan (a hook rajzoláskor nem hívja őket, csak eseménykezelőként)
  const { saveOccupancy, saveBooking, decideTableBooking, deleteBooking } = useBookingActions({ setOccupancy, setBookings, fetchData, postAction });
  const { toggleMaintenance, handleBanEmail, handleUnbanEmail, handleExportDB, handleCleanupOldEvents } = useSystemActions({ setIsMaintenance, blacklistForm, messageApi, fetchData, postAction });
  const { toggleUserRole, initiatePasswordChange, submitPasswordChange, submitOwnPasswordChange, handleDeleteUser, closeCreateUserModal, submitCreateUser, setAdminCategories, markChangelogSeen } = useUserActions({ setLastSeenChangelog, setIsPasswordModalOpen, selectedUserForPassword, setSelectedUserForPassword, setIsOwnPasswordModalOpen, setIsCreateUserModalOpen, setCreatedCredentials, setIsCreatingUser, passwordForm, ownPasswordForm, createUserForm, messageApi, fetchData, postAction });
  const { handleImageUpload, serverNow, saveEvent, openEditEvent, defaultStoreFor, openCopyEvent, handleDeleteTournament, handleDeleteSeries } = useEventActions({ tournaments, userRole, allowedCategories, allowedStores, features, serverOffsetRef, staffList, setIsEventModalOpen, setIsExternalForm, editingEventId, setEditingEventId, setEditingSeries, setIsCopyingEvent, setIsUploading, eventForm, messageApi, modalApi, fetchData, postAction, eligibleHosts, formatEventDate, setBulkTarget, canBulk: !!messaging.canMessage });
  const { initiateJoin, initiateUnsubscribe, submitUnsubscribe, adminAddRegistration, setAttendance, setDecklist, syncRgn, handleRemoveRegistration, handleToggleGate } = useRegistrationActions({ setTournaments, userEmail, setRgnSyncing, setIsEventDetailsModalOpen, selectedEventToJoin, setSelectedEventToJoin, setIsUnsubscribeModalOpen, registrations, setRegistrations, togglingGateId, setTogglingGateId, isUnsubscribing, setIsUnsubscribing, unsubscribeForm, messageApi, pendingMarks, fetchData, postAction });

  return {
    tournaments, setTournaments, loading, userRole, userName, userDisplayName, userEmail, userId, usersList, staffList, openEditEvent, openCopyEvent,
    allowedCategories, allowedStores, canManageStore, defaultStoreFor, serverNow, rgnData, selectedRgnEventId, setSelectedRgnEventId, rgnSyncing, syncRgn, features, hasFeature, canPrerelease, canManage, canManageGame, eligibleHosts, hostNames, setAdminCategories, lastSeenChangelog, markChangelogSeen, sessionChecked,
    selectedStore, handleSelectStore, 
    isMaintenance, toggleMaintenance, occupancy, bookings, publicOccupancy, saveOccupancy, saveBooking, deleteBooking, tableBookings, decideTableBooking, publicTableBookings, publicClosures, messaging, setMessaging, bulkTarget, setBulkTarget, inbox, logs, blacklist, isBlacklistModalOpen, setIsBlacklistModalOpen, handleBanEmail, handleUnbanEmail, blacklistForm, handleExportDB, handleCleanupOldEvents,
    isAuthModalOpen, setIsAuthModalOpen, isRegistering, setIsRegistering, authForm, handleAuthSubmit, handleLogout, toggleUserRole,
    isPasswordModalOpen, setIsPasswordModalOpen, selectedUserForPassword, passwordForm, initiatePasswordChange, submitPasswordChange,
    isOwnPasswordModalOpen, setIsOwnPasswordModalOpen, ownPasswordForm, submitOwnPasswordChange, handleDeleteUser,
    isEventModalOpen, setIsEventModalOpen, isUsersModalOpen, setIsUsersModalOpen, isExternalForm, setIsExternalForm, editingEventId, setEditingEventId, isCopyingEvent, setIsCopyingEvent, eventForm, saveEvent, handleDeleteTournament, editingSeries, handleDeleteSeries, seriesScope,
    isUploading, handleImageUpload, isEventDetailsModalOpen, setIsEventDetailsModalOpen, selectedEventDetails, setSelectedEventDetails,
    selectedEventToJoin, initiateJoin,
    isUnsubscribeModalOpen, setIsUnsubscribeModalOpen, unsubscribeForm, initiateUnsubscribe, submitUnsubscribe, isUnsubscribing,
    isAttendeesModalOpen, setIsAttendeesModalOpen, selectedEventIdForAttendees, setSelectedEventIdForAttendees, registrations, handleRemoveRegistration, attendanceStats, setAttendance, setDecklist, adminAddRegistration,
    messageApi, contextHolder, formatEventDate, fetchData, canRegister, handleToggleGate, togglingGateId,
    isCreateUserModalOpen, setIsCreateUserModalOpen, createUserForm, createdCredentials, isCreatingUser, submitCreateUser, closeCreateUserModal
  };
};