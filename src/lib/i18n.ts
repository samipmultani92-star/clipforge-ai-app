import type { AppLanguage, CaptionStyleId } from '../types';

export interface Translations {
  appName: string;
  offlineBanner: string;
  installApp: string;
  installShortLabel: string;
  pwaInstallTitle: string;
  pwaModalIntro: string;
  pwaAndroidSteps: string;
  pwaIOSSteps: string;
  pwaCopyLinkBtn: string;
  pwaCopiedLinkBtn: string;
  pwaIframeNote: string;
  heroTitle: string;
  heroSubtitle: string;
  uploadTitle: string;
  uploadSubtitle: string;
  selectVideoBtn: string;
  uploadingLabel: string;
  permissionLabel: string;
  permissionRequiredError: string;
  uploadAndLoadBtn: string;
  changeVideoBtn: string;
  settingsTitle: string;
  shortsCountLabel: string;
  customCountHint: string;
  targetLengthLabel: string;
  resolutionLabel: string;
  captionStyleLabel: string;
  framingModeLabel: string;
  smartCrop: string;
  blurFit: string;
  focusLabel: string;
  focusLeft: string;
  focusCenter: string;
  focusRight: string;
  effectsToggle: string;
  musicToggle: string;
  sfxToggle: string;
  captionStyles: Record<CaptionStyleId, string>;
  createShortsBtn: (count: number) => string;
  creatingProgressLabel: string;
  reRenderAllBtn: (count: number) => string;
  downloadAllZipBtn: string;
  clearSessionBtn: string;
  previewRenderedTab: string;
  previewSourceTab: string;
  play: string;
  pause: string;
  jumpStart: string;
  previewClip: string;
  prevMoment: string;
  nextMoment: string;
  previewMoment: string;
  renderMp4Btn: string;
  reRenderBtn: string;
  renderingLabel: string;
  downloadMp4Btn: string;
  sharePhoneBtn: string;
  editCaptionsBtn: string;
  captionsTitle: string;
  editTitle: string;
  editTimestamps: string;
  deleteShort: string;
  hookLabel: string;
  whyInterestingLabel: string;
  resultsHeading: string;
  emptyPreviewHint: string;
  copyrightTitle: string;
  copyrightDisclaimer: string;
  copyrightPoints: string[];
  geminiMissingWarning: string;
}

export const TRANSLATIONS: Record<AppLanguage, Translations> = {
  en: {
    appName: 'AI Shorts Studio',
    offlineBanner: 'You are offline. Previously rendered MP4 Shorts remain downloadable from device storage.',
    installApp: 'Add to Home Screen',
    installShortLabel: 'Save App',
    pwaInstallTitle: 'Add AI Shorts Studio to Home Screen',
    pwaModalIntro:
      'Install AI Shorts Studio like a real phone app for one-tap access and offline MP4 downloads:',
    pwaAndroidSteps: 'Android (Chrome): Tap ⋮ menu at top-right → "Install app" or "Add to Home screen".',
    pwaIOSSteps: 'iPhone / iPad (Safari): Tap Share ↑ → Scroll down → "Add to Home Screen".',
    pwaCopyLinkBtn: 'Copy App Link',
    pwaCopiedLinkBtn: 'App Link Copied!',
    pwaIframeNote:
      'Tip: If opened inside a preview frame, copy the link and open it directly in Chrome or Safari on your phone to see the one-tap Install prompt.',
    heroTitle: '1-Hour Phone Video to Edited Shorts',
    heroSubtitle:
      'Upload any phone video up to 60 minutes (MP4, MOV, WEBM). Pick how many Shorts you want (1–25) and FFmpeg + Gemini AI automatically edit 9:16 Shorts with animated captions, zoom effects, transitions, and music—ready to save to your phone.',
    uploadTitle: '1. Choose Phone Video (Max 1 Hour · Up to 2.5 GB)',
    uploadSubtitle:
      'Processed on this server at ₹0 cost. Temp files are automatically removed after rendering or when you clear the session.',
    selectVideoBtn: 'Choose From Phone',
    uploadingLabel: 'Uploading video to studio...',
    permissionLabel:
      'I confirm I own this video or have permission from the creator to edit and export Shorts from it.',
    permissionRequiredError: 'Please check the permission confirmation box before uploading.',
    uploadAndLoadBtn: 'Upload Phone Video',
    changeVideoBtn: 'Upload Another Video',
    settingsTitle: '2. Choose Shorts Count & Editing Style',
    shortsCountLabel: 'How Many Shorts to Create (1–25)',
    customCountHint: 'Custom',
    targetLengthLabel: 'Clip Length',
    resolutionLabel: 'Export Quality',
    captionStyleLabel: 'Animated Subtitles',
    framingModeLabel: '9:16 Framing',
    smartCrop: 'Smart Crop',
    blurFit: 'Fit + Blur',
    focusLabel: 'Subject Focus',
    focusLeft: 'Left',
    focusCenter: 'Center',
    focusRight: 'Right',
    effectsToggle: 'Zoom + Transitions',
    musicToggle: 'Ambient Music',
    sfxToggle: 'Hook SFX',
    captionStyles: {
      'viral-pop': 'Viral Pop (Animated Highlight)',
      'clean-box': 'Clean Dark Box',
      'neon-highlight': 'Violet Glow',
      minimal: 'Minimal Subtitle',
      none: 'Subtitles Off',
    },
    createShortsBtn: (count: number) =>
      `Auto-Create ${count} Edited ${count === 1 ? 'Short' : 'Shorts'}`,
    creatingProgressLabel: 'Creating your Shorts',
    reRenderAllBtn: (count: number) =>
      `Re-Render All ${count} with Updated Settings`,
    downloadAllZipBtn: 'Download All Ready Shorts (.zip)',
    clearSessionBtn: 'Delete Temp Server Video',
    previewRenderedTab: '9:16 Edited Short',
    previewSourceTab: 'Original Video',
    play: 'Play',
    pause: 'Pause',
    jumpStart: 'Start',
    previewClip: 'Play Clip',
    prevMoment: 'Previous Short',
    nextMoment: 'Next Short',
    previewMoment: 'Preview',
    renderMp4Btn: 'Render MP4',
    reRenderBtn: 'Re-Render',
    renderingLabel: 'Rendering...',
    downloadMp4Btn: 'Download MP4',
    sharePhoneBtn: 'Save to Phone',
    editCaptionsBtn: 'Edit Subtitles',
    captionsTitle: 'Edit Burned-In Subtitles',
    editTitle: 'Edit Title',
    editTimestamps: 'Trim Start / End',
    deleteShort: 'Remove',
    hookLabel: 'Opening Hook',
    whyInterestingLabel: 'Why This Works',
    resultsHeading: 'Generated Shorts',
    emptyPreviewHint: 'Upload a phone video and tap Auto-Create to preview & download your Shorts.',
    copyrightTitle: 'Ownership & Privacy Notice',
    copyrightDisclaimer:
      'Only upload videos you filmed or are authorized to edit. Temporary files are automatically wiped.',
    copyrightPoints: [
      'Uploaded phone videos are kept temporarily only while creating your Shorts.',
      'Finished MP4 files are cached locally in your browser so you can re-download them on your phone.',
    ],
    geminiMissingWarning: 'Server GEMINI_API_KEY is missing. Configure it in Secrets to enable AI video analysis.',
  },
  gu: {
    appName: 'AI Shorts Studio',
    offlineBanner: 'તમે ઑફલાઇન છો. પહેલેથી બનાવેલા MP4 Shorts ફોન પર ડાઉનલોડ કરી શકાય છે.',
    installApp: 'હોમ સ્ક્રીન પર સેવ કરો',
    installShortLabel: 'સેવ એપ',
    pwaInstallTitle: 'ફોનની હોમ સ્ક્રીન પર ઉમેરો',
    pwaModalIntro:
      'ફોનની હોમ સ્ક્રીન પર એપ આઇકન અને ઑફલાઇન MP4 ઍક્સેસ માટે નીચે મુજબ કરો:',
    pwaAndroidSteps: 'Android (Chrome): ઉપર ⋮ મેનૂ દબાવો → "Install app" અથવા "Add to Home screen" પસંદ કરો.',
    pwaIOSSteps: 'iPhone / iPad (Safari): Share ↑ બટન દબાવો → "Add to Home Screen" પસંદ કરો.',
    pwaCopyLinkBtn: 'એપ લિંક કોપી કરો',
    pwaCopiedLinkBtn: 'લિંક કોપી થઈ ગઈ!',
    pwaIframeNote:
      'ટિપ: જો તમે પ્રિવ્યુ ફ્રેમમાં હોવ તો લિંક કોપી કરીને ફોનના Chrome કે Safari માં ખોલો — તરત જ ઇન્સ્ટોલ બટન દેખાશે.',
    heroTitle: '1 કલાકના ફોન વિડિયોમાંથી મનપસંદ Shorts',
    heroSubtitle:
      'તમારા ફોનમાંથી વધુમાં વધુ 1 કલાક સુધીનો વિડિયો (MP4, MOV, WEBM) અપલોડ કરો. તમારી પસંદ મુજબ 1 થી 25 Shorts પસંદ કરો — AI અને FFmpeg સબટાઇટલ, ઝૂમ ઇફેક્ટ, ટ્રાન્ઝિશન અને મ્યુઝિક સાથે 9:16 MP4 Shorts બનાવી આપશે.',
    uploadTitle: '1. ફોન વિડિયો પસંદ કરો (મહત્તમ 1 કલાક · 2.5 GB સુધી)',
    uploadSubtitle:
      '₹0 ખર્ચે ઓપન-સોર્સ FFmpeg અને Gemini AI વડે એડિટિંગ. કામ પૂર્ણ થયે ટેમ્પરરી ફાઇલો આપમેળે ડિલીટ થાય છે.',
    selectVideoBtn: 'ફોનમાંથી વિડિયો પસંદ કરો',
    uploadingLabel: 'વિડિયો અપલોડ થઈ રહ્યો છે...',
    permissionLabel:
      'હું ખાતરી આપું છું કે આ વિડિયો મારો છે અથવા મને તેમાંથી Shorts બનાવવાની પરવાનગી છે.',
    permissionRequiredError: 'વિડિયો અપલોડ કરતા પહેલાં પરવાનગીની ખાતરી પર ટિક કરો.',
    uploadAndLoadBtn: 'વિડિયો અપલોડ કરો',
    changeVideoBtn: 'બીજો વિડિયો અપલોડ કરો',
    settingsTitle: '2. Shorts ની સંખ્યા અને એડિટિંગ સેટિંગ્સ',
    shortsCountLabel: 'કેટલા Shorts બનાવવા છે? (1–25)',
    customCountHint: 'કસ્ટમ',
    targetLengthLabel: 'ક્લિપ લંબાઈ',
    resolutionLabel: 'ક્વોલિટી',
    captionStyleLabel: 'સબટાઇટલ સ્ટાઇલ',
    framingModeLabel: '9:16 ફ્રેમિંગ',
    smartCrop: 'સ્માર્ટ ક્રોપ',
    blurFit: 'ફિટ + બ્લર',
    focusLabel: 'ફોકસ',
    focusLeft: 'ડાબે',
    focusCenter: 'વચ્ચે',
    focusRight: 'જમણે',
    effectsToggle: 'ઝૂમ + ટ્રાન્ઝિશન',
    musicToggle: 'બેકગ્રાઉન્ડ મ્યુઝિક',
    sfxToggle: 'હુક SFX',
    captionStyles: {
      'viral-pop': 'વાયરલ પોપ (હાઇલાઇટ)',
      'clean-box': 'ક્લીન ડાર્ક બોક્સ',
      'neon-highlight': 'વાયોલેટ ગ્લો',
      minimal: 'મિનિમલ સબટાઇટલ',
      none: 'સબટાઇટલ બંધ',
    },
    createShortsBtn: (count: number) => `${count} એડિટ કરેલા Shorts ઓટો-બનાવો`,
    creatingProgressLabel: 'તમારા Shorts બની રહ્યા છે',
    reRenderAllBtn: (count: number) => `નવી સેટિંગ્સ સાથે ફરી ${count} Shorts બનાવો`,
    downloadAllZipBtn: 'બધા Shorts ડાઉનલોડ કરો (.zip)',
    clearSessionBtn: 'સર્વર પરથી ટેમ્પ વિડિયો હટાવો',
    previewRenderedTab: '9:16 એડિટેડ Short',
    previewSourceTab: 'મૂળ વિડિયો',
    play: 'ચલાવો',
    pause: 'રોકો',
    jumpStart: 'શરૂઆત',
    previewClip: 'ક્લિપ જુઓ',
    prevMoment: 'પહેલાનો Short',
    nextMoment: 'આગળનો Short',
    previewMoment: 'જુઓ',
    renderMp4Btn: 'MP4 બનાવો',
    reRenderBtn: 'ફરી બનાવો',
    renderingLabel: 'બની રહ્યું છે...',
    downloadMp4Btn: 'MP4 ડાઉનલોડ કરો',
    sharePhoneBtn: 'ફોનમાં સેવ કરો',
    editCaptionsBtn: 'સબટાઇટલ બદલો',
    captionsTitle: 'વિડિયો સબટાઇટલ સુધારો',
    editTitle: 'શીર્ષક બદલો',
    editTimestamps: 'સમય કાપો/બદલો',
    deleteShort: 'હટાવો',
    hookLabel: 'ઓપનિંગ હુક',
    whyInterestingLabel: 'શા માટે ખાસ છે',
    resultsHeading: 'બનાવેલા Shorts',
    emptyPreviewHint: 'ફોન વિડિયો અપલોડ કરો અને ઓટો-બનાવો દબાવો.',
    copyrightTitle: 'માલિકી અને પ્રાઇવસી નોંધ',
    copyrightDisclaimer:
      'ફક્ત તમારા પોતાના અથવા પરવાનગી ધરાવતા વિડિયો જ અપલોડ કરો. ટેમ્પરરી ફાઇલો આપમેળે દૂર થાય છે.',
    copyrightPoints: [
      'અપલોડ કરેલો વિડિયો ફક્ત તમારા Shorts બનાવવા પૂરતો જ અસ્થાયી રૂપે સચવાય છે.',
      'તૈયાર MP4 ક્લિપ્સ તમારા ફોનના બ્રાઉઝરમાં પણ સેવ રહે છે જેથી ફરી ડાઉનલોડ કરી શકાય.',
    ],
    geminiMissingWarning: 'સર્વર પર GEMINI_API_KEY સેટ નથી. AI વિશ્લેષણ માટે Secrets માં કી ઉમેરો.',
  },
};
