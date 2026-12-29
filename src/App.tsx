import { Activity, lazy, Suspense, useRef, useLayoutEffect, useState, useEffect, useCallback } from 'react';
import { Header } from './components/Header';
import { AcceptanceForm } from './components/AcceptanceForm';
import { PhotoReviewScreen, SubmitSuccessScreen } from './components/PhotoReviewScreen';
import { LocalHistoryModal } from './components/LocalHistoryModal';
import { PhotoLightboxModal } from './components/PhotoLightboxModal';
import {
  CapturedPhoto,
  DraftIdentity,
  CaptureStage,
  Dealer,
  LookupMode,
  MainTab,
  PosmSubmission,
} from './types/posm';
import { CameraCapture } from './components/CameraCapture';
import { capturePeriod, generateSubmissionId } from './utils/format';
import {
  fetchCatalog,
  savedCatalog,
  isDemoMode,
  lookupSubmissionsByDealer,
  lookupSubmissionsByPhone,
  submitPosmReport,
} from './services/posmApi';
import {
  deleteDraft, latestDraft, pruneMedia, saveDraft,
  getLocalSubmissions,
  getSavedTdvProfile,
  saveTdvProfile,
} from './services/localStorageDb';

import { Session, useReports, latest, outcome } from './components/Field';
const Management = lazy(() => import('./components/Management').then(m=>({default:m.Management})));
const LookupView = lazy(() => import('./components/LookupView').then(m => ({ default: m.LookupView })));

export function App() {
  const demoMode = isDemoMode();

  const [activeTab, setActiveTab] = useState<MainTab>('nghiem-thu');
  const [captureStage, setCaptureStage] = useState<CaptureStage>('form');

  // Dealers catalog
  const [initial] = useState(savedCatalog);
  const [programs, setPrograms] = useState<string[]>(initial?.programs ?? []);
  const [guides,setGuides]=useState(initial?.guides??[])
  const [session,setSession]=useState<Session|undefined>(()=>{
    try{
      const saved=JSON.parse(sessionStorage.getItem('posm:manager')||'null')
      if(saved?.token&&saved.expiresAt>Date.now())return saved
    }catch{/* storage unavailable */}
  })
  useEffect(()=>{
    try{
      if(session)sessionStorage.setItem('posm:manager',JSON.stringify(session))
      else sessionStorage.removeItem('posm:manager')
    }catch{/* in-memory fallback */}
    if(!session)return
    const timer=setTimeout(()=>setSession(undefined),Math.max(0,session.expiresAt-Date.now()))
    return ()=>clearTimeout(timer)
  },[session])
  const progress=useReports()
  const admin=useReports(session,()=>setSession(undefined),!!session)
  const reports={...admin,onSaved:(...args:Parameters<typeof admin.onSaved>)=>{
    admin.onSaved(...args)
    progress.onSaved(...args)
  }}
  const pending=reports.rows?.filter(r=>outcome(r.status)==='Chờ duyệt').length
  const [program, setProgram] = useState('');
  const config=guides.find(g=>g.name===program)
  const minimum=config?.minPhotos||1
  const [dealers, setDealers] = useState<Dealer[]>(initial?.dealers ?? []);
  const [catalogNotice,setCatalogNotice] = useState('');
  const [manualRefresh, setManualRefresh] = useState(false);
  const [refreshing, setRefreshing] = useState(true);
  const isLoadingDealers = refreshing && dealers.length === 0;
  const [dealerError, setDealerError] = useState<string | null>(null);

  // Acceptance form state
  const [selectedDealer, setSelectedDealer] = useState<Dealer | null>(null);
  const [tdvName, setTdvName] = useState<string>(() => demoMode ? getSavedTdvProfile().name : '');
  const [tdvPhone, setTdvPhone] = useState<string>(() => getSavedTdvProfile().phone);
  const [note, setNote] = useState<string>('');
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>([]);
  const period = capturedPhotos.length
    ? [...new Set(capturedPhotos.map(photo => capturePeriod(new Date(photo.capturedAt))))].join(' · ')
    : capturePeriod(new Date());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [lastSubmitted, setLastSubmitted] = useState<PosmSubmission | null>(null);

  // Local history & lightbox
  const [localHistory, setLocalHistory] = useState<PosmSubmission[]>(() => getLocalSubmissions());
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{item: PosmSubmission; index: number} | null>(null);
  const openPhoto = (item: PosmSubmission, index: number) => setLightbox({item, index});

  // Deep-link state into Lookup tab
  const [lookupInitialMode, setLookupInitialMode] = useState<LookupMode>('dealer');
  const [lookupInitialDealer, setLookupInitialDealer] = useState<Dealer | null>(null);
  const [lookupInitialPhone, setLookupInitialPhone] = useState<string>('');

  const catalogVersion = useRef(0);
  const loadDealers = useCallback(async (refresh = false) => {
    const version = ++catalogVersion.current;
    setCatalogNotice('');
    setManualRefresh(refresh);
    setRefreshing(true);
    setDealerError(null);
    try {
      const catalog = await fetchCatalog(refresh);
      if (version !== catalogVersion.current) return;
      setDealers(catalog.dealers);
      setPrograms(catalog.programs);
      setGuides(catalog.guides??[]);
      if(refresh){
        const sample = catalog.dealers.length > 0 && catalog.dealers.every(d=>/^DEMO\d+$/i.test(d.code));
        const source = demoMode ? 'Demo ngoại tuyến' : sample ? 'Google Sheets · Đại lý mẫu' : 'Google Sheets';
        const time = new Date().toLocaleTimeString('vi-VN',{hour12:false});
        setCatalogNotice(source+' · '+catalog.dealers.length+' điểm bán · Cập nhật lúc '+time);
      }
    } catch (err) {
      if (version !== catalogVersion.current) return;
      setDealerError(initial ? 'Chưa cập nhật được. Đang dùng danh sách đã lưu trên máy.'
        : err instanceof Error ? err.message : 'Không tải được danh sách đại lý.');
    } finally {
      if (version === catalogVersion.current) setRefreshing(false);
    }
  }, [initial,demoMode]);

  useEffect(() => {
    loadDealers();
    const reloadCatalog=()=>void loadDealers()
    window.addEventListener('online',reloadCatalog)
    return ()=>window.removeEventListener('online',reloadCatalog)
  }, [loadDealers]);

  // Persist TDV name/phone convenience defaults
  useEffect(() => {
    saveTdvProfile({ name: tdvName, phone: tdvPhone });
  }, [tdvName, tdvPhone]);

  const [identity, setIdentity] = useState<(DraftIdentity & {kind?: string; brand?: string}) | null>(null);
  const [draftError, setDraftError] = useState('');
  const [restored, setRestored] = useState(false);
  const [saved, setSaved] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const sending = useRef(false);
  const [hydrated, setHydrated] = useState(false);
  useEffect(()=>{
    if(hydrated&&!identity&&programs.length===1&&program!==programs[0])setProgram(programs[0])
  },[hydrated,identity,program,programs])

  useEffect(() => {
    let active = true;
    const network = () => setOnline(navigator.onLine);
    window.addEventListener('online', network);
    window.addEventListener('offline', network);
    latestDraft().then(draft => {
      if (active) setLocalHistory(getLocalSubmissions());
      if (!active || !draft?.photos.length) return;
      setIdentity({ id: draft.id, retryKey: draft.retryKey, kind: draft.kind, brand: draft.brand });
      setProgram(draft.program);
      setSelectedDealer(draft.dealer);
      setTdvName(draft.tdvName);
      setTdvPhone(draft.tdvPhone);
      setNote(draft.note);
      setCapturedPhotos(draft.photos);
      setRestored(true);
      setCaptureStage('review');
    }).catch(() => {
      if (active) setDraftError('Không đọc được bản nháp. Kiểm tra bộ nhớ trình duyệt.');
    }).finally(() => {
      if (active) {
        setHydrated(true);
        void pruneMedia().catch(() => {});
      }
    });
    return () => {
      active = false;
      window.removeEventListener('online', network);
      window.removeEventListener('offline', network);
    };
  }, []);

  useLayoutEffect(() => {
    if (!identity || !selectedDealer) return;
    let active = true;
    setSaved(false);
    saveDraft({ ...identity, program, period, dealer: selectedDealer, tdvName, tdvPhone, note, photos: capturedPhotos })
      .then(() => {
        if (active) { setSaved(true); setDraftError(''); }
      }).catch(() => {
        if (active) setDraftError('Không lưu được bản nháp. Đừng đóng trang trước khi gửi thành công.');
      });
    return () => { active = false; };
  }, [identity, selectedDealer, program, period, tdvName, tdvPhone, note, capturedPhotos]);

  // Older drafts predate assignment and product fields. Require confirmation before submitting.
  useEffect(()=>{
    if(!restored || !selectedDealer || selectedDealer.repCode)return;
    const d=dealers.find(x=>x.code===selectedDealer.code);
    if(d?.repCode && d.repName){setSelectedDealer(d);setTdvName(d.repName)}
  },[restored,dealers,selectedDealer]);
  const handleCapturePhoto = (photo: CapturedPhoto) => {
    if (!identity) setIdentity({ id: generateSubmissionId(), retryKey: crypto.randomUUID() });
    setCapturedPhotos(prev => [...prev, photo]);
    setSubmitError(null);
  };

  const enrichPhoto = (photo: CapturedPhoto) => {
    if (sending.current) return;
    setCapturedPhotos(prev => prev.some(p => p.id === photo.id)
      ? prev.map(p => p.id === photo.id ? { ...photo, note: p.note } : p) : prev);
  };

  const resetDraft = () => {
    if (identity) void deleteDraft(identity.id).catch(() => setDraftError('Không xóa được bản nháp trên máy.'));
    setIdentity(null);
    setRestored(false);
    setCapturedPhotos([]);
  };

  const handleUpdatePhotoNote = (photoId: string, photoNote: string) => {
    setCapturedPhotos((prev) =>
      prev.map((p) => (p.id === photoId ? { ...p, note: photoNote } : p))
    );
  };

  const handleRemovePhoto = (photoId: string) => {
    const next = capturedPhotos.filter((photo) => photo.id !== photoId);
    setCapturedPhotos(next);
    setSubmitError(null);
    if (!next.length) {
      resetDraft();
      setCaptureStage('form');
    }
  };

  // Dealer, TDV and general note are already printed on every confirmed JPEG.
  const discardPhotos = (clearNote = false) => {
    if (isSubmitting) return false;
    const discarded = [
      capturedPhotos.length && `${capturedPhotos.length} ảnh chưa gửi cùng ghi chú từng ảnh`,
      clearNote && note.trim() && 'ghi chú chung',
    ].filter(Boolean);
    if (discarded.length) {
      const message = `Bỏ ${discarded.join(' và ')} của ${selectedDealer?.name}?`;
      if (!window.confirm(message)) return false;
    }
    if (clearNote) setNote('');
    resetDraft();
    setSubmitError(null);
    return true;
  };

  const handleSubmitReport = async () => {
    if(capturedPhotos.length<minimum)return;
    if (sending.current || !identity || !program || !selectedDealer || capturedPhotos.length === 0) return;
    if (!demoMode && !navigator.onLine) {
      setSubmitError('Chưa có mạng. Hãy gửi lại khi có kết nối.');
      return;
    }
    sending.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const submission = await submitPosmReport({
        ...identity,
        program,
        period,
        dealer: selectedDealer,
        tdvName,
        tdvPhone,
        note,
        photos: capturedPhotos,
      });
      setIdentity(null);
      setRestored(false);
      setDraftError('');
      setLastSubmitted(submission);
      progress.reload()
      if(session)admin.reload()
      // Keep the selected program for the next stop.
      setLocalHistory(getLocalSubmissions());
      setCapturedPhotos([]);
      setNote('');
      setCaptureStage('success');
    } catch (err) {
      const message = err instanceof Error && !(err instanceof TypeError) && err.name !== 'TimeoutError'
        ? err.message : 'Chưa nhận được xác nhận từ máy chủ.';
      if(message.includes('tối thiểu')){
        setSubmitError(message)
        void loadDealers(true)
      }else setSubmitError(message + ' Kiểm tra mạng và gửi lại với cùng mã phiếu.');
    } finally {
      sending.current = false;
      setIsSubmitting(false);
    }
  };

  const changeDealer = (dealer: Dealer | null, retake?: PosmSubmission) => {
    const clearNote = Boolean(selectedDealer && selectedDealer.code !== dealer?.code);
    if (!discardPhotos(clearNote)) return;
    setSelectedDealer(dealer);
    if (!demoMode) setTdvName(dealer?.repName || '');
    if (retake) {
      setProgram(retake.program || '');
    }
    setCaptureStage('form');
    setActiveTab('nghiem-thu');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const retake = (row:PosmSubmission) => {
    const d=dealers.find(x=>x.code===row.dealerCode);
    if (!d) { window.alert('Khách hàng không còn trong danh mục.'); return; }
    setIsHistoryOpen(false);
    changeDealer(d,row);
  };
  const [lookupMounted, mountLookup] = useState(false);
  const [historyJump, setHistoryJump] = useState(0);
  const handleJumpToDealerLookup = (submission: PosmSubmission) => {
    mountLookup(true);
    setHistoryJump(n => n + 1);
    const matched = dealers.find((d) => d.code === submission.dealerCode) ?? {
      code: submission.dealerCode,
      name: submission.dealerName,
      province: submission.dealerProvince,
      district: submission.dealerDistrict,
      region: '',
      address: submission.dealerAddress,
    };
    setLookupInitialMode('dealer');
    setLookupInitialDealer(matched);
    setLookupInitialPhone('');
    setActiveTab('tra-cuu');
  };

  const cameraScroll = useRef<number | null>(null);
  const openCamera = () => {
    cameraScroll.current = window.scrollY;
    setCaptureStage('camera');
  };
  useLayoutEffect(() => {
    if (captureStage === 'camera' || cameraScroll.current === null) return;
    window.scrollTo(0, cameraScroll.current);
    cameraScroll.current = null;
  }, [captureStage]);
  if (!hydrated) return <p role="status" className="p-5 text-center">Đang mở phiên nghiệm thu…</p>;
  const routeMap=lastSubmitted&&progress.rows?latest(progress.rows.filter(r=>r.program===program)):null
  const stops=routeMap&&selectedDealer?.repCode&&!progress.error?dealers.flatMap(d=>{
    if(d.region!==selectedDealer.region||d.repCode!==selectedDealer.repCode||d.code===selectedDealer.code)return []
    const label=outcome(routeMap.get(d.code)?.status)
    return label==='Chưa chụp'||label==='Cần chụp lại'?[{d,label}]:[]
  }).sort((a,b)=>Number(b.label==='Cần chụp lại')-Number(a.label==='Cần chụp lại')).slice(0,3):[]
  const camera = activeTab === 'nghiem-thu' && captureStage === 'camera' && selectedDealer ? (
        <CameraCapture
          dealer={selectedDealer}
          tdvName={tdvName}
          tdvPhone={tdvPhone}
          program={program}
          generalNote={note}
          existingPhotos={capturedPhotos}
          maxPhotos={3}
          onCapturePhoto={handleCapturePhoto}
          onAddress={enrichPhoto}
          onRetake={id => setCapturedPhotos(prev => prev.filter(p => p.id !== id))}
          draftError={draftError}
          onBack={() => {
            if (capturedPhotos.length > 0) {
              setCaptureStage('review');
            } else {
              setCaptureStage('form');
            }
          }}
          onFinishToReview={() => setCaptureStage('review')}
        />
    ) : null;

  return (<>
    {camera}
    <div style={camera ? {display:"none"} : undefined} className="posm-shell min-h-dvh flex flex-col bg-[#FAF7F7] text-[#1F1A1A]">
      <Header online={online}
        demoMode={demoMode}
        onOpenHistory={() => setIsHistoryOpen(true)}
      />

      {/* Primary Tab Navigation */}
      <nav className="max-w-4xl w-full mx-auto bg-white sm:bg-transparent sm:px-6 sm:pt-3">
        <div
          role="tablist"
          aria-label="POSM - HMB Miền Nam"
          className="flex items-center gap-1 border-b border-[#EAE0E0]"
        >
          {([['nghiem-thu','Chụp ảnh'],['tra-cuu','Tra cứu'],['duyet','Duyệt'],['dashboard','Tiến độ']] as const).map(([key,label])=>
            <button type="button" role="tab" key={key} aria-description={key==='duyet'&&session&&pending!=null?pending+' phiếu chờ duyệt':undefined} aria-selected={activeTab===key}
              className={'flex-1 sm:flex-none px-0.5 sm:px-5 max-[375px]:text-xs whitespace-nowrap py-3 text-[13px] sm:text-base font-bold border-b-[3px] '+(activeTab===key?'text-red-700 border-red-700':'text-stone-600 border-transparent')}
              onClick={()=>{if(key==='tra-cuu')mountLookup(true);setActiveTab(key)}}>{label}{key==='duyet'&&session&&pending!=null&&<span aria-hidden="true" className="ml-1 inline-block rounded-full bg-red-700 px-1.5 text-xs text-white tabular-nums">({pending})</span>}</button>)}
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {activeTab === 'nghiem-thu' && (identity || draftError || !online) && (
          <div role="status" className="mb-3 rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm">
            {identity && <p className="font-semibold break-words">
              {restored ? 'Đã khôi phục' : 'Bản nháp'} · {identity.id}
            </p>}
            {draftError ? <p className="text-red-700">{draftError}</p> : identity &&
              <p className="text-stone-600">{saved ? 'Đã lưu trên máy' : 'Đang lưu…'} · {capturedPhotos.length}/3 ảnh</p>}
            {!online && <p className="text-amber-800">Đang ngoại tuyến. Bạn vẫn có thể chụp đủ ảnh và gửi khi có mạng.</p>}
          </div>
        )}
        {activeTab === 'nghiem-thu' && captureStage === 'form' && (
          <AcceptanceForm
            demoMode={demoMode}
            dealers={dealers}
            isLoadingDealers={isLoadingDealers}
            refreshing={refreshing && manualRefresh}
            catalogNotice={catalogNotice}
            dealerError={dealerError}
            selectedDealer={selectedDealer}
            tdvName={tdvName}
            tdvPhone={tdvPhone}
            note={note}
            program={program}
            period={period}
            programs={programs}
            progress={progress} guide={config?.guide} minimum={minimum}
            product={[config?.kind,config?.brand].filter(Boolean).join(' · ')}
            returning={!!lastSubmitted||localHistory.length>0}
            onChangeProgram={setProgram}
            onSelectDealer={changeDealer}
            photoCount={capturedPhotos.length}
            onDiscardPhotos={() => discardPhotos()}
            onReloadDealers={() => loadDealers(true)}
            onChangeTdvName={setTdvName}
            onChangeTdvPhone={setTdvPhone}
            onChangeNote={setNote}
            onContinue={() => capturedPhotos.length ? setCaptureStage('review') : openCamera()}
          />
        )}

        {activeTab === 'nghiem-thu' && captureStage === 'review' && selectedDealer && (
          <PhotoReviewScreen minimum={minimum}
            dealer={selectedDealer}
            tdvName={tdvName}
            tdvPhone={tdvPhone}
            note={note}
            program={[program,selectedDealer.region,selectedDealer.repCode].filter(Boolean).join(' · ')}
            period={period}
            photos={capturedPhotos}
            isSubmitting={isSubmitting}
            submitError={submitError}
            onUpdatePhotoNote={handleUpdatePhotoNote}
            onRemovePhoto={handleRemovePhoto}
            onCaptureMore={openCamera}
            onBackToForm={() => setCaptureStage('form')}
            onSubmit={handleSubmitReport}
          />
        )}

        {activeTab === 'nghiem-thu' && captureStage === 'success' && lastSubmitted && (
          <SubmitSuccessScreen stops={stops} onNext={d=>{setLastSubmitted(null);changeDealer(d)}}
            submission={lastSubmitted}
            onGoToLookup={() => handleJumpToDealerLookup(lastSubmitted)}
            onStartNew={() => {
              setSelectedDealer(null);
              if(!demoMode)setTdvName('');
              setLastSubmitted(null);
              setCapturedPhotos([]);
              setCaptureStage('form');
            }}
          />
        )}

        {lookupMounted && <Activity mode={activeTab==='tra-cuu'?'visible':'hidden'}>
          <Suspense fallback={<p role="status">Đang mở tra cứu…</p>}>
            <LookupView progress={progress} retake={retake}
              loadingCatalog={isLoadingDealers}
              key={historyJump}
              programs={programs}
              dealers={dealers}
              demoMode={demoMode}
              initialMode={lookupInitialMode}
              initialDealer={lookupInitialDealer}
              initialPhone={lookupInitialPhone}
              onLookupByDealer={lookupSubmissionsByDealer}
              onLookupByPhone={lookupSubmissionsByPhone}
              onRetakeForDealer={changeDealer}
              onPreviewSubmissionPhotos={openPhoto}
            />
          </Suspense>
        </Activity>}
        {(activeTab==='duyet'||activeTab==='dashboard')&&<Suspense fallback={<p>Đang mở quản lý…</p>}>
          <Management {...{dealers,programs,session,setSession,reports}} dashboard={activeTab==='dashboard'}/>
        </Suspense>}
      </main>

      {/* Footer */}
      <footer className="py-6 px-4 text-center text-xs text-muted">
        POSM - HMB Miền Nam
      </footer>

      {/* Modals */}
      <LocalHistoryModal dealers={dealers} retake={retake}
        isOpen={isHistoryOpen}
        submissions={localHistory}
        onClose={() => setIsHistoryOpen(false)}
        onInspectInLookup={handleJumpToDealerLookup}
        onPreviewPhotos={openPhoto}
      />

      <PhotoLightboxModal
        submission={lightbox?.item ?? null}
        startIndex={lightbox?.index ?? 0}
        onClose={() => setLightbox(null)}
      />
    </div>
  </>);
}

export default App;
