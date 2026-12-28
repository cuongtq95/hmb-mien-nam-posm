import { lazy, Suspense, useState, useEffect, useCallback } from 'react';
import { Header } from './components/Header';
import { AcceptanceForm } from './components/AcceptanceForm';
import { PhotoReviewScreen, SubmitSuccessScreen } from './components/PhotoReviewScreen';
import { LocalHistoryModal } from './components/LocalHistoryModal';
import { PhotoLightboxModal } from './components/PhotoLightboxModal';
import {
  CapturedPhoto,
  CaptureStage,
  Dealer,
  LookupMode,
  MainTab,
  PosmSubmission,
} from './types/posm';
import { capturePeriod } from './utils/format';
import {
  fetchCatalog,
  savedCatalog,
  isDemoMode,
  lookupSubmissionsByDealer,
  lookupSubmissionsByPhone,
  submitPosmReport,
} from './services/posmApi';
import {
  getLocalSubmissions,
  getSavedTdvProfile,
  saveTdvProfile,
} from './services/localStorageDb';

const CameraCapture = lazy(() => import('./components/CameraCapture').then(m => ({ default: m.CameraCapture })));
const LookupView = lazy(() => import('./components/LookupView').then(m => ({ default: m.LookupView })));

export function App() {
  const demoMode = isDemoMode();

  const [activeTab, setActiveTab] = useState<MainTab>('nghiem-thu');
  const [captureStage, setCaptureStage] = useState<CaptureStage>('form');

  // Dealers catalog
  const [initial] = useState(savedCatalog);
  const [programs, setPrograms] = useState<string[]>(initial?.programs ?? []);
  const [program, setProgram] = useState('');
  const [dealers, setDealers] = useState<Dealer[]>(initial?.dealers ?? []);
  const [refreshing, setRefreshing] = useState(true);
  const isLoadingDealers = refreshing && dealers.length === 0;
  const [dealerError, setDealerError] = useState<string | null>(null);

  // Acceptance form state
  const [selectedDealer, setSelectedDealer] = useState<Dealer | null>(null);
  const [tdvName, setTdvName] = useState<string>(() => getSavedTdvProfile().name);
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

  const loadDealers = useCallback(async () => {
    setRefreshing(true);
    setDealerError(null);
    try {
      const catalog = await fetchCatalog();
      setDealers(catalog.dealers);
      setPrograms(catalog.programs);
    } catch (err) {
      setDealerError(initial ? 'Chưa cập nhật được. Đang dùng danh sách đã lưu trên máy.'
        : err instanceof Error ? err.message : 'Không tải được danh sách đại lý.');
    } finally {
      setRefreshing(false);
    }
  }, [initial]);

  useEffect(() => {
    loadDealers();
  }, [loadDealers]);

  // Persist TDV name/phone convenience defaults
  useEffect(() => {
    saveTdvProfile({ name: tdvName, phone: tdvPhone });
  }, [tdvName, tdvPhone]);

  const handleCapturePhoto = (photo: CapturedPhoto) => {
    setCapturedPhotos((prev) => [...prev, photo]);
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
    if (!next.length) setCaptureStage('form');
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
    setCapturedPhotos([]);
    setSubmitError(null);
    return true;
  };

  const handleSubmitReport = async () => {
    if (isSubmitting || !program || !selectedDealer || capturedPhotos.length === 0) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const submission = await submitPosmReport({
        program,
        period,
        dealer: selectedDealer,
        tdvName,
        tdvPhone,
        note,
        photos: capturedPhotos,
      });
      setLastSubmitted(submission);
      setProgram('');
      setLocalHistory(getLocalSubmissions());
      setCapturedPhotos([]);
      setNote('');
      setCaptureStage('success');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Gửi phiếu thất bại. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const changeDealer = (dealer: Dealer | null) => {
    const clearNote = Boolean(selectedDealer && selectedDealer.code !== dealer?.code);
    if (!discardPhotos(clearNote)) return;
    setSelectedDealer(dealer);
    setCaptureStage('form');
    setActiveTab('nghiem-thu');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const [historyJump, setHistoryJump] = useState(0);
  const handleJumpToDealerLookup = (submission: PosmSubmission) => {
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

  // Full-screen Camera Mode replaces chrome cleanly (identical to Ferrolip POSM)
  if (activeTab === 'nghiem-thu' && captureStage === 'camera' && selectedDealer) {
    return (
      <Suspense fallback={<p role="status" className="p-6 text-center">Đang mở camera…</p>}>
        <CameraCapture
          dealer={selectedDealer}
          tdvName={tdvName}
          tdvPhone={tdvPhone}
          program={program}
          generalNote={note}
          existingPhotos={capturedPhotos}
          maxPhotos={3}
          onCapturePhoto={handleCapturePhoto}
          onBack={() => {
            if (capturedPhotos.length > 0) {
              setCaptureStage('review');
            } else {
              setCaptureStage('form');
            }
          }}
          onFinishToReview={() => setCaptureStage('review')}
        />
      </Suspense>
    );
  }

  return (
    <div className="posm-shell min-h-dvh flex flex-col bg-[#FAF7F7] text-[#1F1A1A]">
      <Header
        demoMode={demoMode}
        onOpenHistory={() => setIsHistoryOpen(true)}
      />

      {/* Primary Tab Navigation */}
      <nav className="max-w-4xl w-full mx-auto bg-white sm:bg-transparent sm:px-6 sm:pt-3">
        <div
          role="tablist"
          aria-label="Nghiệm thu POSM"
          className="flex items-center gap-1 border-b border-[#EAE0E0]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'nghiem-thu'}
            onClick={() => setActiveTab('nghiem-thu')}
            className={`relative flex-1 sm:flex-none px-4 py-3 text-sm sm:text-base font-bold transition-colors ${
              activeTab === 'nghiem-thu'
                ? 'text-[#C8161D]'
                : 'text-[#6B5E5E] hover:text-[#1F1A1A]'
            }`}
          >
            Nghiệm thu
            {activeTab === 'nghiem-thu' && (
              <span
                aria-hidden="true"
                className="absolute left-0 right-0 -bottom-px h-[3px] rounded-t-full bg-[#C8161D]"
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'tra-cuu'}
            onPointerEnter={() => void import('./components/LookupView').catch(() => {})}
            onClick={() => setActiveTab('tra-cuu')}
            className={`relative flex-1 sm:flex-none px-4 py-3 text-sm sm:text-base font-bold transition-colors ${
              activeTab === 'tra-cuu'
                ? 'text-[#C8161D]'
                : 'text-[#6B5E5E] hover:text-[#1F1A1A]'
            }`}
          >
            Tra cứu
            {activeTab === 'tra-cuu' && (
              <span
                aria-hidden="true"
                className="absolute left-0 right-0 -bottom-px h-[3px] rounded-t-full bg-[#C8161D]"
              />
            )}
          </button>
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {activeTab === 'nghiem-thu' && captureStage === 'form' && (
          <AcceptanceForm
            dealers={dealers}
            isLoadingDealers={isLoadingDealers}
            refreshing={refreshing}
            dealerError={dealerError}
            selectedDealer={selectedDealer}
            tdvName={tdvName}
            tdvPhone={tdvPhone}
            note={note}
            program={program}
            period={period}
            programs={programs}
            onChangeProgram={setProgram}
            onSelectDealer={changeDealer}
            photoCount={capturedPhotos.length}
            onDiscardPhotos={() => discardPhotos()}
            onReloadDealers={loadDealers}
            onChangeTdvName={setTdvName}
            onChangeTdvPhone={setTdvPhone}
            onChangeNote={setNote}
            onContinue={() => setCaptureStage(capturedPhotos.length ? 'review' : 'camera')}
          />
        )}

        {activeTab === 'nghiem-thu' && captureStage === 'review' && selectedDealer && (
          <PhotoReviewScreen
            dealer={selectedDealer}
            tdvName={tdvName}
            tdvPhone={tdvPhone}
            note={note}
            program={program}
            period={period}
            photos={capturedPhotos}
            isSubmitting={isSubmitting}
            submitError={submitError}
            onUpdatePhotoNote={handleUpdatePhotoNote}
            onRemovePhoto={handleRemovePhoto}
            onCaptureMore={() => setCaptureStage('camera')}
            onBackToForm={() => setCaptureStage('form')}
            onSubmit={handleSubmitReport}
          />
        )}

        {activeTab === 'nghiem-thu' && captureStage === 'success' && lastSubmitted && (
          <SubmitSuccessScreen
            submission={lastSubmitted}
            onGoToLookup={() => handleJumpToDealerLookup(lastSubmitted)}
            onStartNew={() => {
              setSelectedDealer(null);
              setLastSubmitted(null);
              setCapturedPhotos([]);
              setCaptureStage('form');
            }}
          />
        )}

        {activeTab === 'tra-cuu' && (
          <Suspense fallback={<p role="status">Đang mở tra cứu…</p>}>
            <LookupView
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
        )}
      </main>

      {/* Footer */}
      <footer className="py-6 px-4 text-center text-xs text-[#8C7B7B]">
        Hệ thống nghiệm thu trưng bày POSM · HMB Miền Nam
      </footer>

      {/* Modals */}
      <LocalHistoryModal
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
  );
}

export default App;
