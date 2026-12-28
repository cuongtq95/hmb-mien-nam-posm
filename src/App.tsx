import { useState, useEffect, useCallback } from 'react';
import { Header } from './components/Header';
import { AcceptanceForm } from './components/AcceptanceForm';
import { CameraCapture } from './components/CameraCapture';
import { PhotoReviewScreen, SubmitSuccessScreen } from './components/PhotoReviewScreen';
import { LookupView } from './components/LookupView';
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
import { DEFAULT_PERIOD } from './data/sampleData';
import {
  fetchDealers,
  unlock,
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

export function App() {
  const demoMode = isDemoMode();
  const [locked, setLocked] = useState(!demoMode);
  const [connecting, setConnecting] = useState(false);

  const [activeTab, setActiveTab] = useState<MainTab>('nghiem-thu');
  const [captureStage, setCaptureStage] = useState<CaptureStage>('form');

  // Dealers catalog
  const [dealers, setDealers] = useState<Dealer[]>([]);
  const [isLoadingDealers, setIsLoadingDealers] = useState(true);
  const [dealerError, setDealerError] = useState<string | null>(null);

  // Acceptance form state
  const [selectedDealer, setSelectedDealer] = useState<Dealer | null>(null);
  const [tdvName, setTdvName] = useState<string>(() => getSavedTdvProfile().name);
  const [tdvPhone, setTdvPhone] = useState<string>(() => getSavedTdvProfile().phone);
  const [note, setNote] = useState<string>('');
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [lastSubmitted, setLastSubmitted] = useState<PosmSubmission | null>(null);

  // Local history & lightbox
  const [localHistory, setLocalHistory] = useState<PosmSubmission[]>(() => getLocalSubmissions());
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [lightboxSubmission, setLightboxSubmission] = useState<PosmSubmission | null>(null);

  // Deep-link state into Lookup tab
  const [lookupInitialMode, setLookupInitialMode] = useState<LookupMode>('dealer');
  const [lookupInitialDealer, setLookupInitialDealer] = useState<Dealer | null>(null);
  const [lookupInitialPhone, setLookupInitialPhone] = useState<string>('');

  const loadDealers = useCallback(async () => {
    setIsLoadingDealers(true);
    setDealerError(null);
    try {
      const list = await fetchDealers();
      setDealers(list);
    } catch (err) {
      setDealerError(err instanceof Error ? err.message : 'Không tải được danh sách đại lý.');
    } finally {
      setIsLoadingDealers(false);
    }
  }, []);

  useEffect(() => {
    if (demoMode) loadDealers();
  }, [demoMode, loadDealers]);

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
    if (isSubmitting || !selectedDealer || capturedPhotos.length === 0) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const submission = await submitPosmReport({
        period: DEFAULT_PERIOD,
        dealer: selectedDealer,
        tdvName,
        tdvPhone,
        note,
        photos: capturedPhotos,
      });
      setLastSubmitted(submission);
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

  const handleJumpToDealerLookup = (submission: PosmSubmission) => {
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

  if (locked) {
    return (
      <main className="min-h-dvh grid place-items-center bg-[#FAF7F7] p-5">
        <form className="w-full max-w-sm rounded-2xl bg-white border border-[#EAE0E0] p-6 shadow-sm space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (connecting) return;
            const code = String(new FormData(event.currentTarget).get('code') || '');
            setConnecting(true);
            setDealerError(null);
            try {
              setDealers(await unlock(code));
              setIsLoadingDealers(false);
              setLocked(false);
            } catch (err) {
              setDealerError(err instanceof TypeError ? 'Không thể kết nối. Kiểm tra mạng rồi thử lại.'
                : err instanceof Error ? err.message : 'Vui lòng thử lại.');
            } finally {
              setConnecting(false);
            }
          }}>
          <p className="font-bold text-sm text-[#C8161D]">HMB MIỀN NAM</p>
          <h1 className="font-extrabold text-2xl">Nghiệm thu POSM</h1>
          <label className="block text-sm font-semibold">Mã truy cập nội bộ
            <input name="code" type="password" required autoComplete="off"
              className="block w-full rounded-xl border border-[#DFD5D5] p-3 mt-2 text-base" />
          </label>
          {dealerError && <p role="alert" className="text-sm text-red-700">{dealerError}</p>}
          <button disabled={connecting} className="w-full rounded-xl bg-[#C8161D] text-white py-3 font-bold disabled:opacity-60">
            {connecting ? 'Đang kết nối…' : 'Tiếp tục'}
          </button>
          <p className="text-xs text-[#6B5E5E]">Liên hệ quản lý để nhận mã. Tải lại trang để khóa phiên làm việc.</p>
        </form>
      </main>
    );
  }

  // Full-screen Camera Mode replaces chrome cleanly (identical to Ferrolip POSM)
  if (activeTab === 'nghiem-thu' && captureStage === 'camera' && selectedDealer) {
    return (
      <CameraCapture
        dealer={selectedDealer}
        tdvName={tdvName}
        tdvPhone={tdvPhone}
        period={DEFAULT_PERIOD}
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
    );
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#FAF7F7] text-[#1F1A1A]">
      <Header
        demoMode={demoMode}
        localHistoryCount={localHistory.length}
        onOpenHistory={() => setIsHistoryOpen(true)}
      />

      {/* Primary Tab Navigation */}
      <nav className="max-w-4xl w-full mx-auto px-4 sm:px-6 pt-3">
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
            className={`relative px-4 py-3 text-sm sm:text-base font-bold transition-colors ${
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
            onClick={() => setActiveTab('tra-cuu')}
            className={`relative px-4 py-3 text-sm sm:text-base font-bold transition-colors ${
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
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6">
        {activeTab === 'nghiem-thu' && captureStage === 'form' && (
          <AcceptanceForm
            dealers={dealers}
            isLoadingDealers={isLoadingDealers}
            dealerError={dealerError}
            selectedDealer={selectedDealer}
            tdvName={tdvName}
            tdvPhone={tdvPhone}
            note={note}
            period={DEFAULT_PERIOD}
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
            period={DEFAULT_PERIOD}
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
          <LookupView
            dealers={dealers}
            demoMode={demoMode}
            initialMode={lookupInitialMode}
            initialDealer={lookupInitialDealer}
            initialPhone={lookupInitialPhone}
            onLookupByDealer={lookupSubmissionsByDealer}
            onLookupByPhone={lookupSubmissionsByPhone}
            onRetakeForDealer={changeDealer}
            onPreviewSubmissionPhotos={setLightboxSubmission}
          />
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
        onPreviewPhotos={setLightboxSubmission}
      />

      <PhotoLightboxModal
        submission={lightboxSubmission}
        onClose={() => setLightboxSubmission(null)}
      />
    </div>
  );
}

export default App;
