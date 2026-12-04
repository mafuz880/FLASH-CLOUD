import React, { createContext, useContext, useEffect, useState } from 'react';
import { resolveFriendlyFileType } from '../utils/cloudLogic';

export type AppLanguage = 'en' | 'bn';

export const LANGUAGE_STORAGE_KEY = 'flash_cloud_lang_v1';

interface Translations {
  // Brand & common
  brandName: string;
  personalVault: string;
  cancel: string;
  close: string;
  done: string;
  create: string;
  delete: string;
  deleteForever: string;
  recover: string;
  download: string;
  preview: string;
  rename: string;
  copied: string;
  copy: string;
  back: string;
  saving: string;
  loadingApp: string;
  helpline: string;

  // Login screen (balanced split view + trust assurances)
  loginTab: string;
  signupTab: string;
  loginHeroHeadline: string;
  loginHeroSubheadline: string;
  loginStageGallery: string;
  loginStagePhotosVideos: string;
  loginStageMyFolders: string;
  loginStageSubfoldersHint: string;
  loginStageSampleItems: string;
  loginStageCloudUpload: string;
  loginStagePrivateVault: string;
  loginStagePinLabel: string;
  orbitFoldersTab: string;
  orbitGalleryTab: string;
  orbitLockerTab: string;
  highlight1Title: string;
  highlight1Desc: string;
  highlight2Title: string;
  highlight2Desc: string;
  highlight3Title: string;
  highlight3Desc: string;
  welcomeBack: string;
  welcomeBackSub: string;
  createAccountTitle: string;
  createAccountSub: string;
  usernameLabel: string;
  usernamePlaceholder: string;
  usernameClaimGuarantee: string;
  phoneLabel: string;
  phonePlaceholder: string;
  signInWithGmail: string;
  createAccountWithGmail: string;
  signingInGmail: string;
  creatingAccountGmail: string;
  newHerePrompt: string;
  createAccountLink: string;
  alreadyHaveAccountPrompt: string;
  loginLink: string;
  trustRow1Title: string;
  trustRow2Title: string;
  trustRow3Title: string;
  privateVaultSynced: string;
  switchToCreateAccountArrow: string;
  iframeNotice: string;
  openGmailNewTab: string;
  previewWorkspaceDemo: string;
  setupKeysMissingShort: string;
  setupSqlMissingShort: string;
  setupGuideButton: string;
  copyUrlButton: string;
  vercelRedirectHelpBtn: string;
  previewOauthNotice: string;
  openMainSiteBtn: string;
  setupModalTitle: string;
  setupStep3Title: string;
  setupStep3Subtitle: string;
  setupOpenGoogleProviderBtn: string;
  setupOpenUrlConfigBtn: string;
  setupCurrentOriginLabel: string;
  setupOAuthTargetLabel: string;
  setupPreviewBadge: string;
  setupProdBadge: string;
  setupSiteUrlLabel: string;
  setupRedirectWildcardLabel: string;
  setupRedirectExactLabel: string;
  setupVercelFixTitle: string;
  setupVercelFixDesc: string;
  setupVercelStep1: string;
  setupVercelStep2: string;
  setupVercelStep3: string;

  // Navigation & Sidebar
  navGallery: string;
  navAudio: string;
  navFiles: string;
  navTrash: string;
  navFavourite: string;
  navLocker: string;
  recentLabel: string;
  noRecentItems: string;
  lockerOpenBadge: string;
  lockerPinBadge: string;
  uploadButton: string;
  backToAdmin: string;
  backToDevPortal: string;
  signOut: string;
  closeMenu: string;
  openMenu: string;
  emailShortLabel: string;
  phoneShortLabel: string;
  notProvided: string;
  languageLabel: string;
  themesLabel: string;
  themeFladePurple: string;
  themeEcube: string;
  themeDefaultBadge: string;
  themeActiveBadge: string;
  themeSoonBadge: string;
  themeUpcomingMidnight: string;
  themeUpcomingOcean: string;
  themeUpcomingSunset: string;

  // TopBar & Toolbar
  searchPlaceholder: string;
  clearSearch: string;
  backToAllFiles: string;
  backToLockerRoot: string;
  createNewFolder: string;
  newFolder: string;
  privateVaultUnlocked: string;
  lockVault: string;
  emptyTrash: string;
  trashInfoBar: string;
  allMedia: string;
  photos: string;
  videos: string;
  audioTabLabel: string;
  audioSectionHint: string;
  addFilesAria: string;
  uploadToCloudTitle: string;

  // Filter dropdown
  filterPrefix: string;
  sortHeader: string;
  sortNewest: string;
  sortNewestShort: string;
  sortNewestHint: string;
  sortOldest: string;
  sortOldestShort: string;
  sortOldestHint: string;
  sortLargest: string;
  sortLargestShort: string;
  sortLargestHint: string;
  sortSmallest: string;
  sortSmallestShort: string;
  sortSmallestHint: string;

  // Cards
  storedInPrivateLocker: string;
  openFolder: string;
  transferFolder: string;
  moveOutOfLocker: string;
  moveToLocker: string;
  addToFavourite: string;
  unfavourite: string;
  permanentDelete: string;
  itemsShort: string;
  totalItemsLabel: string;
  updatedLabel: string;

  // Empty & Locked states
  lockedTitle: string;
  lockedDesc: string;
  unlockLockerBtn: string;
  createLockerPinBtn: string;
  emptySearchTitle: string;
  emptySearchDesc: string;
  emptyGalleryTitle: string;
  emptyGalleryDesc: string;
  emptyAudioTitle: string;
  emptyAudioDesc: string;
  playAudioBtn: string;
  pauseAudioBtn: string;
  loadingAudioLabel: string;
  audioInlineError: string;
  emptyTrashTitle: string;
  emptyTrashDesc: string;
  emptyFavTitle: string;
  emptyFavDesc: string;
  emptyLockerFolderTitle: string;
  emptyLockerRootTitle: string;
  emptyLockerDesc: string;
  emptyFolderTitle: string;
  emptyFolderDesc: string;
  emptyRootTitle: string;
  emptyRootDesc: string;
  createFolderBtn: string;
  uploadFilesBtn: string;

  // Confirmations & Prompts
  emptyTrashConfirmTitle: string;
  emptyTrashConfirmMsg: string;
  moveFolderTrashMsg: string;
  moveFileTrashMsg: string;
  permDeleteFolderMsg: string;
  permDeleteFileMsg: string;
  newLockedFolderTitle: string;
  newFolderTitle: string;
  folderNameLabel: string;
  createFolderSubmit: string;
  renameFolderTitle: string;
  renameFileTitle: string;
  newNameLabel: string;
  saveNameSubmit: string;

  // Upload Modal
  uploadModalLockerTitle: string;
  uploadModalCloudTitle: string;
  lockerDestinationLabel: string;
  destinationFolderLabel: string;
  chooseExisting: string;
  newFolderPlaceholder: string;
  lockerVaultRoot: string;
  dropFilesPrompt: string;
  maxUploadSubtitle: string;
  maxUploadWarning: string;
  chooseFilesBtn: string;
  finalizing: string;
  uploadingLabel: string;
  calculatingEta: string;
  queuedLabel: string;
  estimatedSpeedPrefix: string;
  speedSourceRecent: string;
  speedSourceNetwork: string;
  skipDuplicatesBtn: string;
  uploadAnywayBtn: string;
  alreadyUploadedBadge: string;
  duplicateLockerLocation: string;
  duplicateDriveLocation: string;
  duplicateConfirmedNotice: string;
  duplicateConfirmRequiredError: string;
  chooseOneFileError: string;
  couldNotCreateFolder: string;
  uploadFailed: string;
  addMoreFilesBtn: string;
  clearQueueBtn: string;
  batchProgressLabel: string;
  pageDropTitle: string;
  pageDropSubtitleLocker: string;
  pageDropSubtitleCloud: string;
  maxBatchSubtitle: string;

  // Preview Modal
  previewUnavailableImg: string;
  retryPreview: string;
  previewUnavailableDoc: string;
  downloadFileBtn: string;
  prevMedia: string;
  nextMedia: string;
  mediaFilmstripLabel: string;
  videoLabel: string;
  resetZoom: string;
  resetZoomAria: string;
  rotateFileAria: string;
  loadingPreview: string;
  codecUnsupportedTitle: string;
  codecUnsupportedDesc: string;
  officePreviewNote: string;
  archiveContentsTitle: string;
  archiveEmptyOrEncrypted: string;
  archiveZip64Notice: string;
  previewTruncatedNote: string;
  formattedViewBtn: string;
  rawViewBtn: string;
  copyTextBtn: string;
  renderGraphicBtn: string;
  sourceViewBtn: string;

  // Transfer Folder Modal
  moveOutOfLockerTitle: string;
  transferToFolderTitle: string;
  transferLockerSubtitle: string;
  currentFolderPrefix: string;
  unassigned: string;
  chooseDestFolder: string;
  hideNewFolder: string;
  noUnlockedFolders: string;
  currentBadge: string;
  movingBtn: string;
  transferringBtn: string;
  moveOutBtn: string;
  transferBtn: string;
  errChooseUnlockedFolder: string;
  errChooseDiffFolder: string;
  errCouldNotTransfer: string;

  // Multi-select & Bulk Actions
  selectItems: string;
  cancelSelection: string;
  selectAll: string;
  deselectAll: string;
  moveSelectedFolder: string;
  bulkTrashConfirmMsg: string;
  bulkPermDeleteConfirmMsg: string;
  bulkTransferSubtitle: string;

  // Locker PIN Modal
  createLockerPinTitle: string;
  unlockPrivateLockerTitle: string;
  setupPinDesc: string;
  unlockPinDesc: string;
  sixCharPinLabel: string;
  confirmPinLabel: string;
  keypadBrand: string;
  clearBtn: string;
  checkingBtn: string;
  setPinAndOpenBtn: string;
  unlockVaultBtn: string;
  nextPinBarLabel: string;
  pinMismatchError: string;
  tooManyAttemptsError: string;
  incorrectPinError: string;
  unableToVerifyPin: string;

  // Helpline Modal
  helplineTitle: string;
  emailSentTitle: string;
  sendAnotherMessage: string;
  helplineEmailToLabel: string;
  fromGmailLabel: string;
  signInToSendDirect: string;
  confirmSendTitle: string;
  subjectLabel: string;
  subjectPlaceholder: string;
  yourMessageLabel: string;
  messagePlaceholder: string;
  sendingBtn: string;
  confirmAndSendBtn: string;
  sendEmailBtn: string;
  openEmailAppBtn: string;
  writeMessageError: string;
  sendEmailError: string;
  defaultHelplineSubject: string;

  // Banned Screen
  suspendedBadge: string;
  accountSuspendedTitle: string;
  accountSuspendedDesc: string;
  suspendedOnLabel: string;
  supportMailLabel: string;
  contactHelplineBtn: string;
  appealNotePrefix: string;

  // Admin Console & Inspector
  adminConsoleSubtitle: string;
  adminWorkspaceSection: string;
  adminNavUsers: string;
  adminNavUsersShort: string;
  adminNavAnalytics: string;
  adminNavAnalyticsShort: string;
  adminNavActivity: string;
  adminNavActivityShort: string;
  adminNavFiles: string;
  adminNavFilesShort: string;
  adminRecentUploadersLabel: string;
  adminNoRecentUploaders: string;
  adminActiveInspection: string;
  adminVerifiedBadge: string;
  adminReturnDrive: string;
  adminExitPortal: string;
  adminPortalTitle: string;
  adminCommandPlaceholder: string;
  adminCommandShortcut: string;
  adminThemeLight: string;
  adminThemeDark: string;
  adminKpiTotalUsers: string;
  adminKpiPlatformStorage: string;
  adminKpiStoredFiles: string;
  adminKpiSuspendedAccounts: string;
  adminKpiRealtimeEnforcement: string;
  adminActiveShort: string;
  adminBannedShort: string;
  adminLockedShort: string;
  adminDriveLabel: string;
  adminLockerLabel: string;
  adminTrashLabel: string;
  adminUsersTitle: string;
  adminUsersSubtitle: string;
  adminExportCsv: string;
  adminExportedCsv: string;
  adminSearchUsersPlaceholder: string;
  adminFilterAll: string;
  adminFilterActive: string;
  adminFilterBanned: string;
  adminSortMostStorage: string;
  adminSortNewestAccount: string;
  adminSortUsernameAz: string;
  adminColAccount: string;
  adminColContact: string;
  adminColFilesFolders: string;
  adminColStorageUsed: string;
  adminColStatus: string;
  adminColActions: string;
  adminInspectBtn: string;
  adminInspectDataBtn: string;
  adminBanBtn: string;
  adminUnbanBtn: string;
  adminSelfBadge: string;
  adminNoUsersTitle: string;
  adminNoUsersFilteredTitle: string;
  adminNoUsersDesc: string;
  adminNoUsersFilteredDesc: string;
  adminResetFilters: string;
  adminSelectAll: string;
  adminClearSelection: string;
  adminBulkBan: string;
  adminBulkUnban: string;
  adminBulkExport: string;
  adminBulkUpdating: string;
  adminDrawerTitle: string;
  adminDrawerOpenWorkspace: string;
  adminDrawerRecentFiles: string;
  adminDrawerNoFiles: string;
  adminDrawerJoinedOn: string;
  adminDrawerStorageSplit: string;
  adminAnalyticsTitle: string;
  adminAnalyticsSubtitle: string;
  adminGrowthTitle: string;
  adminGrowthSubtitle: string;
  adminWindow7d: string;
  adminWindow14d: string;
  adminWindow30d: string;
  adminVaultDistribution: string;
  adminVaultDistributionSub: string;
  adminTotalUsedLabel: string;
  adminCategoryBreakdown: string;
  adminCategoryBreakdownSub: string;
  adminTopConsumers: string;
  adminTopConsumersSub: string;
  adminActivityTitle: string;
  adminActivitySubtitle: string;
  adminActivityFilterAll: string;
  adminActivityFilterUploads: string;
  adminActivityFilterUsers: string;
  adminActivityFilterLocker: string;
  adminActivityFilterModeration: string;
  adminActivityEmpty: string;
  adminEventJoined: string;
  adminEventBanned: string;
  adminEventUploaded: string;
  adminEventTrashed: string;
  adminEventLocker: string;
  adminAuditTitle: string;
  adminAuditSubtitle: string;
  adminAuditSearchPlaceholder: string;
  adminScopeAll: string;
  adminScopeDrive: string;
  adminScopeLocker: string;
  adminScopeTrash: string;
  adminScopePhotos: string;
  adminScopeVideos: string;
  adminScopeDocuments: string;
  adminColFile: string;
  adminColOwner: string;
  adminColLocation: string;
  adminColSize: string;
  adminColUpdated: string;
  adminCleanTrashBtn: string;
  adminDeleteSelectedBtn: string;
  adminDeletingFiles: string;
  adminConfirmDeleteFilesTitle: string;
  adminConfirmCleanTrashTitle: string;
  adminConfirmDeleteSingleDesc: string;
  adminConfirmCleanTrashDesc: string;
  adminConfirmDeleteBtn: string;
  adminNoFilesAudit: string;
  adminNoFilesMatchAudit: string;
  adminCmdTitle: string;
  adminCmdEmpty: string;
  adminCmdSectionActions: string;
  adminCmdSectionNav: string;
  adminCmdSectionUsers: string;
  adminCmdSectionFiles: string;
  adminCmdToggleTheme: string;
  adminCmdToggleLang: string;
  adminCmdCleanTrash: string;
  adminInspectVaultUnlocked: string;
  adminInspectTrashEmptyNotice: string;
  adminBackToAdminBtn: string;
  adminUserPurgedBadge: string;
  adminTrashSubAll: string;
  adminTrashSubUserPurged: string;
  adminRestoreToUserBtn: string;
  adminRestoreSelectedBtn: string;
  adminRestoringFiles: string;
  adminEventUserPurged: string;
  adminInspectUserPurgedNotice: string;
  adminDrawerPurgedLabel: string;
  adminSchemaBannerTitle: string;
  adminSchemaBannerDesc: string;
  copyMigrationSqlBtn: string;
  openSqlEditorBtn: string;
  recheckSchemaBtn: string;
  checkingSchemaBtn: string;
  adminFilterAdmins: string;
  superAdminRoleLabel: string;
  subAdminRoleLabel: string;
  subAdminVerifiedBadge: string;
  makeSubAdminBtn: string;
  revokeSubAdminBtn: string;
  confirmMakeSubAdminTitle: string;
  confirmRevokeSubAdminTitle: string;
  confirmMakeSubAdminDesc: string;
  confirmRevokeSubAdminDesc: string;
  adminEventSubAdminPromoted: string;
  subAdminApplying: string;
  changeAdminPinBtn: string;
  changeAdminPinTitle: string;
  changeAdminPinDesc: string;
  currentAdminPinLabel: string;
  newAdminPinLabel: string;
  confirmNewAdminPinLabel: string;
  saveAdminPinBtn: string;
  adminPinUpdatedMsg: string;
  currentAdminPinWrongError: string;
  adminPortalLockedTitle: string;
  adminPortalLockedDesc: string;
  unlockAdminPortalBtn: string;
}

const EN: Translations = {
  brandName: 'FLASH CLOUD',
  personalVault: 'Personal Vault',
  cancel: 'Cancel',
  close: 'Close',
  done: 'Done',
  create: 'Create',
  delete: 'Delete',
  deleteForever: 'Delete Forever',
  recover: 'Recover',
  download: 'Download',
  preview: 'Preview',
  rename: 'Rename',
  copied: 'Copied',
  copy: 'Copy',
  back: 'Back',
  saving: 'Saving...',
  loadingApp: 'Loading Flash Cloud...',
  helpline: 'Helpline',

  loginTab: 'Log In',
  signupTab: 'Create Account',
  loginHeroHeadline: 'Your personal cloud vault, built around folders.',
  loginHeroSubheadline:
    'Organize photos, videos, and documents inside clean folders with a PIN-protected Private Locker and safe Trash recovery.',
  loginStageGallery: 'Gallery',
  loginStagePhotosVideos: 'Photos & Videos',
  loginStageMyFolders: 'Design Assets',
  loginStageSubfoldersHint: 'Folders · Organized',
  loginStageSampleItems: '14 items · Updated today',
  loginStageCloudUpload: 'Private Locker',
  loginStagePrivateVault: '6-char PIN vault',
  loginStagePinLabel: 'PIN LOCKED',
  orbitFoldersTab: 'Folders',
  orbitGalleryTab: 'Gallery',
  orbitLockerTab: 'Locker',
  highlight1Title: '01. Google-Verified Sign-In',
  highlight1Desc: 'Passwordless Gmail OAuth. Flash Cloud never asks for or stores your Google password.',
  highlight2Title: '02. Private Locker PIN',
  highlight2Desc: 'Keep sensitive folders and files isolated behind a 6-character vault PIN.',
  highlight3Title: '03. Safe Trash & Helpline',
  highlight3Desc: 'Deleted files move to Trash for recovery first, backed by direct Helpline support.',
  welcomeBack: 'Welcome back',
  welcomeBackSub: 'Sign in once with your Gmail — stays signed in automatically for 30 days.',
  createAccountTitle: 'Create your vault account',
  createAccountSub: 'Set a unique username and phone number, then verify once with Gmail.',
  usernameLabel: 'Username',
  usernamePlaceholder: 'Enter your username',
  usernameClaimGuarantee: 'Your username stays reserved exclusively for your verified Gmail.',
  phoneLabel: 'Phone Number',
  phonePlaceholder: '+880 1711-000111',
  signInWithGmail: 'Sign in with Gmail',
  createAccountWithGmail: 'Continue with Gmail',
  signingInGmail: 'Signing in...',
  creatingAccountGmail: 'Creating account...',
  newHerePrompt: 'New here?',
  createAccountLink: 'Create an account',
  alreadyHaveAccountPrompt: 'Already have an account?',
  loginLink: 'Log in',
  trustRow1Title: 'Passwordless Google verification — your Gmail password is never shared',
  trustRow2Title: 'Owner-isolated files with an optional 6-character Private Locker PIN',
  trustRow3Title: 'Recoverable Trash and direct Helpline support whenever you need it',
  privateVaultSynced: 'Private vault synced with Gmail',
  switchToCreateAccountArrow: 'Switch to Create Account →',
  iframeNotice: 'Google Sign-In opens in a new tab outside this embedded preview.',
  openGmailNewTab: 'Open Gmail Sign-In',
  previewWorkspaceDemo: 'Open Demo',
  setupKeysMissingShort: 'Supabase connection keys are missing in this deployment.',
  setupSqlMissingShort: 'Database SQL tables are not created yet.',
  setupGuideButton: 'Setup Guide & SQL',
  copyUrlButton: 'Copy URL',
  vercelRedirectHelpBtn: 'Login sends to Vercel?',
  previewOauthNotice:
    'You are on a Vercel preview URL. Gmail sign-in will return directly to https://flash-cloud.vercel.app so other devices are not asked for Vercel login.',
  openMainSiteBtn: 'Open Main Site',
  setupModalTitle: 'Supabase Setup & OAuth Check',
  setupStep3Title: '03. Google Provider & Vercel Redirect Fix',
  setupStep3Subtitle:
    'To stop Gmail login from sending other devices to vercel.com/login, keep your Site URL and Redirect URLs on your main production domain.',
  setupOpenGoogleProviderBtn: 'Google Provider',
  setupOpenUrlConfigBtn: 'URL Config',
  setupCurrentOriginLabel: 'Opened Browser URL',
  setupOAuthTargetLabel: 'OAuth Return URL (Active)',
  setupPreviewBadge: 'Vercel Preview',
  setupProdBadge: 'Main Domain',
  setupSiteUrlLabel: 'Supabase Site URL (Replace any -xxx.vercel.app preview URL)',
  setupRedirectWildcardLabel: 'Supabase Redirect URLs — Entry 1 (Wildcard)',
  setupRedirectExactLabel: 'Supabase Redirect URLs — Entry 2 (Exact Trailing Slash)',
  setupVercelFixTitle: 'Why other devices see vercel.com/login after Gmail Sign-In:',
  setupVercelFixDesc:
    'Supabase creates the account first, then falls back to Site URL if Redirect URLs does not match. If Site URL points to a Vercel preview URL, Vercel Deployment Protection blocks other devices.',
  setupVercelStep1:
    'Open Supabase URL Config above and set Site URL to https://flash-cloud.vercel.app (never a preview URL with random letters).',
  setupVercelStep2:
    'Under Redirect URLs, add BOTH https://flash-cloud.vercel.app/** and https://flash-cloud.vercel.app/ then click Save.',
  setupVercelStep3:
    'Always share https://flash-cloud.vercel.app (or disable Vercel Deployment Protection on preview builds in Vercel Settings).',

  navGallery: 'Gallery',
  navAudio: 'Audio',
  navFiles: 'Files',
  navTrash: 'Trash',
  navFavourite: 'Favourite',
  navLocker: 'Locker',
  recentLabel: 'Recent',
  noRecentItems: 'No recent items yet',
  lockerOpenBadge: 'Open',
  lockerPinBadge: 'PIN',
  uploadButton: 'Upload',
  backToAdmin: 'Back to Admin',
  backToDevPortal: 'Back to Developer Portal',
  signOut: 'Sign out',
  closeMenu: 'Close menu',
  openMenu: 'Open navigation menu',
  emailShortLabel: 'mail:',
  phoneShortLabel: 'PHONE:',
  notProvided: 'Not provided',
  languageLabel: 'Language',
  themesLabel: 'Themes',
  themeFladePurple: 'Flade Purple',
  themeEcube: 'Ecube',
  themeDefaultBadge: 'Default',
  themeActiveBadge: 'Active',
  themeSoonBadge: 'Soon',
  themeUpcomingMidnight: 'Midnight Neon',
  themeUpcomingOcean: 'Ocean Breeze',
  themeUpcomingSunset: 'Sunset Rose',

  searchPlaceholder: 'Search files...',
  clearSearch: 'Clear search',
  backToAllFiles: 'Back to All Files',
  backToLockerRoot: 'Back to Locker Root',
  createNewFolder: 'Create New Folder',
  newFolder: 'New Folder',
  privateVaultUnlocked: 'Private Vault Unlocked',
  lockVault: 'Lock Vault',
  emptyTrash: 'Empty Trash',
  trashInfoBar: 'Deleted files and folders are kept here until you recover or permanently delete them.',
  allMedia: 'All Media',
  photos: 'Photos',
  videos: 'Videos',
  audioTabLabel: 'Audio',
  audioSectionHint: 'Audio files only',
  addFilesAria: 'Add files',
  uploadToCloudTitle: 'Upload files to cloud',

  filterPrefix: 'Filter:',
  sortHeader: 'Sort & Filter Files',
  sortNewest: 'Newest Uploaded',
  sortNewestShort: 'Newest',
  sortNewestHint: 'Recent uploads first',
  sortOldest: 'Oldest Uploaded',
  sortOldestShort: 'Oldest',
  sortOldestHint: 'Earlier uploads first',
  sortLargest: 'Largest Size',
  sortLargestShort: 'Largest',
  sortLargestHint: 'Heaviest files first',
  sortSmallest: 'Smallest Size',
  sortSmallestShort: 'Smallest',
  sortSmallestHint: 'Lightest files first',

  storedInPrivateLocker: 'Stored in Private Locker',
  openFolder: 'Open Folder',
  transferFolder: 'Transfer Folder',
  moveOutOfLocker: 'Move out of Locker',
  moveToLocker: 'Move to Locker',
  addToFavourite: 'Add to Favourite',
  unfavourite: 'Unfavourite',
  permanentDelete: 'Permanent Delete',
  itemsShort: 'ITEMS',
  totalItemsLabel: 'TOTAL ITEM :',
  updatedLabel: 'UPDATED :',

  selectItems: 'Select',
  cancelSelection: 'Cancel',
  selectAll: 'Select All',
  deselectAll: 'Clear',
  moveSelectedFolder: 'Transfer',
  bulkTrashConfirmMsg: 'Move the selected items to Trash? You can recover them later from Trash.',
  bulkPermDeleteConfirmMsg: 'Permanently delete the selected items and all their contents? This cannot be undone.',
  bulkTransferSubtitle: 'Choose a destination folder for the selected files',

  lockedTitle: 'Private Locker is Locked',
  lockedDesc: 'Enter your 6-character PIN to access your protected files and folders.',
  unlockLockerBtn: 'Unlock Locker',
  createLockerPinBtn: 'Create Locker PIN',
  emptySearchTitle: 'No matching files found',
  emptySearchDesc: 'Try another keyword or clear your search filter.',
  emptyGalleryTitle: 'No photos or videos yet',
  emptyGalleryDesc: 'Upload pictures or videos and they will appear here automatically.',
  emptyAudioTitle: 'No audio files yet',
  emptyAudioDesc: 'Upload MP3, WAV, FLAC, M4A, or voice recordings and they will appear here automatically.',
  playAudioBtn: 'Play',
  pauseAudioBtn: 'Pause',
  loadingAudioLabel: 'Loading...',
  audioInlineError: 'Open preview or download to play',
  emptyTrashTitle: 'Trash is empty',
  emptyTrashDesc: 'Deleted folders and files will appear here for recovery or permanent deletion.',
  emptyFavTitle: 'No favourites yet',
  emptyFavDesc: 'Click the star icon on any file, photo, video, or folder to keep it here.',
  emptyLockerFolderTitle: 'This locked folder is empty',
  emptyLockerRootTitle: 'Private Locker is empty',
  emptyLockerDesc: 'Upload private files here, create a locked folder, or choose Move to Locker from any item menu.',
  emptyFolderTitle: 'This folder is empty',
  emptyFolderDesc: 'Upload files or create a subfolder inside this folder.',
  emptyRootTitle: 'No folders yet',
  emptyRootDesc: 'Create a folder first or upload files to organize everything inside folders.',
  createFolderBtn: 'Create Folder',
  uploadFilesBtn: 'Upload Files',

  emptyTrashConfirmTitle: 'Empty Trash?',
  emptyTrashConfirmMsg: 'All items in Trash will be permanently deleted and cannot be recovered.',
  moveFolderTrashMsg: 'Are you sure you want to move this folder to Trash? You can recover it later from Trash.',
  moveFileTrashMsg: 'Are you sure you want to move this file to Trash? You can recover it later from Trash.',
  permDeleteFolderMsg: 'This folder and any files inside it will be permanently removed and cannot be undone.',
  permDeleteFileMsg: 'This file will be permanently removed from Flash Cloud storage and cannot be recovered.',
  newLockedFolderTitle: 'Create New Locked Folder',
  newFolderTitle: 'Create New Folder',
  folderNameLabel: 'Folder Name',
  createFolderSubmit: 'Create Folder',
  renameFolderTitle: 'Rename Folder',
  renameFileTitle: 'Rename File',
  newNameLabel: 'New Name',
  saveNameSubmit: 'Save Name',

  uploadModalLockerTitle: 'Upload to Private Locker',
  uploadModalCloudTitle: 'Upload to Flash Cloud',
  lockerDestinationLabel: 'Locker Destination',
  destinationFolderLabel: 'Destination Folder',
  chooseExisting: 'Choose Existing',
  newFolderPlaceholder: 'Enter new folder name...',
  lockerVaultRoot: 'Locker Vault (Root)',
  dropFilesPrompt: 'Drop photos, videos, or documents here',
  maxUploadSubtitle: 'Max 100 MB per file · Unlimited total size',
  maxUploadWarning: 'Files up to 100 MB are queued automatically; files over 100 MB are skipped.',
  chooseFilesBtn: 'Choose Files',
  finalizing: 'Finalizing...',
  uploadingLabel: 'Uploading...',
  calculatingEta: 'Calculating time...',
  queuedLabel: 'Queued',
  estimatedSpeedPrefix: 'Est.',
  speedSourceRecent: 'recent',
  speedSourceNetwork: 'network',
  skipDuplicatesBtn: 'Skip Duplicates',
  uploadAnywayBtn: 'Upload Anyway',
  alreadyUploadedBadge: 'Already uploaded',
  duplicateLockerLocation: 'Private Locker',
  duplicateDriveLocation: 'Drive',
  duplicateConfirmedNotice: 'Duplicate files approved for re-upload.',
  duplicateConfirmRequiredError: 'Choose "Skip Duplicates" or "Upload Anyway" above before uploading.',
  chooseOneFileError: 'Please choose at least one file to upload.',
  couldNotCreateFolder: 'Could not create folder',
  uploadFailed: 'Upload failed',
  addMoreFilesBtn: 'Add More',
  clearQueueBtn: 'Clear All',
  batchProgressLabel: 'Overall Batch Progress',
  pageDropTitle: 'Drop any number of files anywhere to upload',
  pageDropSubtitleLocker: 'Dropped files will open inside your Private Locker upload queue',
  pageDropSubtitleCloud: 'Dropped files will open directly in the Flash Cloud upload queue',
  maxBatchSubtitle: '100 MB per file · Unlimited total size & file count',

  previewUnavailableImg: 'Could not load the image preview right now.',
  retryPreview: 'Retry Preview',
  previewUnavailableDoc: 'Preview is unavailable for this file format. Download to open on your device.',
  downloadFileBtn: 'Download File',
  prevMedia: 'Previous item',
  nextMedia: 'Next item',
  mediaFilmstripLabel: 'Folder media strip',
  videoLabel: 'Video',
  resetZoom: 'Reset',
  resetZoomAria: 'Reset zoom to 1x',
  rotateFileAria: 'Rotate 90 degrees',
  loadingPreview: 'Loading preview...',
  codecUnsupportedTitle: 'Your browser cannot play this media codec directly',
  codecUnsupportedDesc: 'Download the file to open it in your device video or audio player.',
  officePreviewNote: 'Office and packaged files open natively on your device after downloading.',
  archiveContentsTitle: 'Archive Contents',
  archiveEmptyOrEncrypted: 'Empty or encrypted archive — download to extract.',
  archiveZip64Notice: 'Large ZIP64 archive — download to view all entries on your device.',
  previewTruncatedNote: 'Showing the first 512 KB for fast preview. Download for the full file.',
  formattedViewBtn: 'Formatted',
  rawViewBtn: 'Raw',
  copyTextBtn: 'Copy Text',
  renderGraphicBtn: 'Graphic',
  sourceViewBtn: 'Source',

  moveOutOfLockerTitle: 'Move out of Locker',
  transferToFolderTitle: 'Transfer to Folder',
  transferLockerSubtitle: 'Private Locker -> Select an unlocked folder',
  currentFolderPrefix: 'Current folder:',
  unassigned: 'Unassigned',
  chooseDestFolder: 'Choose Destination Folder',
  hideNewFolder: 'Hide New Folder',
  noUnlockedFolders: 'No unlocked folders yet. Create a new folder above to move this file out.',
  currentBadge: 'Current',
  movingBtn: 'Moving...',
  transferringBtn: 'Transferring...',
  moveOutBtn: 'Move out',
  transferBtn: 'Transfer',
  errChooseUnlockedFolder: 'Please choose or create an unlocked folder.',
  errChooseDiffFolder: 'Please select a different destination folder.',
  errCouldNotTransfer: 'Could not transfer file',

  createLockerPinTitle: 'Create Locker PIN',
  unlockPrivateLockerTitle: 'Unlock Private Locker',
  setupPinDesc: 'Set a 6-character secret PIN using the Flash Cloud keypad below.',
  unlockPinDesc: 'Enter your 6-character Locker PIN using the built-in keypad.',
  sixCharPinLabel: '6-Character PIN',
  confirmPinLabel: 'Confirm 6-Character PIN',
  keypadBrand: 'Flash Cloud Keypad',
  clearBtn: 'Clear',
  checkingBtn: 'Checking...',
  setPinAndOpenBtn: 'Set PIN & Open',
  unlockVaultBtn: 'Unlock Vault',
  nextPinBarLabel: 'Next',
  pinMismatchError: 'PINs do not match. Please enter the same 6-character PIN twice.',
  tooManyAttemptsError: 'Too many incorrect PIN attempts. Please wait 30 seconds before trying again.',
  incorrectPinError: 'Incorrect PIN. Please enter your 6-character Locker PIN.',
  unableToVerifyPin: 'Unable to verify Locker PIN.',

  helplineTitle: 'Flash Cloud Helpline',
  emailSentTitle: 'Email Sent Successfully',
  sendAnotherMessage: 'Send Another Message',
  helplineEmailToLabel: 'Helpline Email (To)',
  fromGmailLabel: 'From (Your Gmail):',
  signInToSendDirect: 'Sign in with your Gmail account to send directly from Flash Cloud, or open your email app below.',
  confirmSendTitle: 'Confirm sending this email?',
  subjectLabel: 'Subject',
  subjectPlaceholder: 'Write a short subject...',
  yourMessageLabel: 'Your Message',
  messagePlaceholder: 'Describe your problem here...',
  sendingBtn: 'Sending...',
  confirmAndSendBtn: 'Confirm & Send',
  sendEmailBtn: 'Send Email',
  openEmailAppBtn: 'Open Email App',
  writeMessageError: 'Please write your message before sending.',
  sendEmailError: 'Could not send email right now.',
  defaultHelplineSubject: 'Flash Cloud Helpline Support',

  suspendedBadge: 'Suspended',
  accountSuspendedTitle: 'Account Suspended',
  accountSuspendedDesc: 'Your Flash Cloud access has been suspended by the administrator. File uploads, downloads, and Drive access are disabled for this account.',
  suspendedOnLabel: 'Suspended On',
  supportMailLabel: 'Support Mail',
  contactHelplineBtn: 'Contact Helpline',
  appealNotePrefix: 'Appeal your suspension directly via',

  adminConsoleSubtitle: 'Developer Console',
  adminWorkspaceSection: 'Workspace',
  adminNavUsers: 'Users & Directory',
  adminNavUsersShort: 'Users',
  adminNavAnalytics: 'Storage Analytics',
  adminNavAnalyticsShort: 'Analytics',
  adminNavActivity: 'Activity Feed',
  adminNavActivityShort: 'Activity',
  adminNavFiles: 'Files & Cleanup',
  adminNavFilesShort: 'Files',
  adminRecentUploadersLabel: 'Recent Uploaders',
  adminNoRecentUploaders: 'No uploads yet',
  adminActiveInspection: 'Active Inspection',
  adminVerifiedBadge: 'Verified Admin',
  adminReturnDrive: 'Return to Drive',
  adminExitPortal: 'Exit Portal',
  adminPortalTitle: 'Developer Portal',
  adminCommandPlaceholder: 'Search commands, users, or files...',
  adminCommandShortcut: 'Ctrl K',
  adminThemeLight: 'Light mode',
  adminThemeDark: 'Dark mode',
  adminKpiTotalUsers: 'Total Users',
  adminKpiPlatformStorage: 'Platform Storage',
  adminKpiStoredFiles: 'Stored Files',
  adminKpiSuspendedAccounts: 'Suspended Accounts',
  adminKpiRealtimeEnforcement: 'Real-time enforcement',
  adminActiveShort: 'active',
  adminBannedShort: 'banned',
  adminLockedShort: 'locked',
  adminDriveLabel: 'Standard Drive',
  adminLockerLabel: 'Private Locker',
  adminTrashLabel: 'Trash',
  adminUsersTitle: 'Registered Users',
  adminUsersSubtitle: 'Click any user row for a quick drawer, select accounts for bulk actions, or open full Drive inspection.',
  adminExportCsv: 'Export CSV',
  adminExportedCsv: 'Exported CSV',
  adminSearchUsersPlaceholder: 'Search username, email, phone...',
  adminFilterAll: 'All',
  adminFilterActive: 'Active',
  adminFilterBanned: 'Banned',
  adminSortMostStorage: 'Sort: Most Storage',
  adminSortNewestAccount: 'Sort: Newest Account',
  adminSortUsernameAz: 'Sort: Username A-Z',
  adminColAccount: 'Account',
  adminColContact: 'Contact',
  adminColFilesFolders: 'Files / Folders',
  adminColStorageUsed: 'Storage Used',
  adminColStatus: 'Status',
  adminColActions: 'Actions',
  adminInspectBtn: 'Inspect',
  adminInspectDataBtn: 'Inspect Data',
  adminBanBtn: 'Ban',
  adminUnbanBtn: 'Unban',
  adminSelfBadge: 'Admin',
  adminNoUsersTitle: 'No registered users found yet',
  adminNoUsersFilteredTitle: 'No users match this filter',
  adminNoUsersDesc: 'Accounts created with Google Sign-In will appear here.',
  adminNoUsersFilteredDesc: 'Clear search or switch status filter to view all accounts.',
  adminResetFilters: 'Reset Filters',
  adminSelectAll: 'Select all',
  adminClearSelection: 'Clear',
  adminBulkBan: 'Ban Selected',
  adminBulkUnban: 'Unban Selected',
  adminBulkExport: 'Export Selected',
  adminBulkUpdating: 'Applying...',
  adminDrawerTitle: 'Account Quick View',
  adminDrawerOpenWorkspace: 'Open Full Workspace',
  adminDrawerRecentFiles: 'Recent Files',
  adminDrawerNoFiles: 'No uploaded files for this account yet.',
  adminDrawerJoinedOn: 'Joined',
  adminDrawerStorageSplit: 'Storage Distribution',
  adminAnalyticsTitle: 'Storage Analytics & Trends',
  adminAnalyticsSubtitle: 'Daily upload velocity, cumulative growth, vault share, and top consumers.',
  adminGrowthTitle: 'Upload & Storage Growth',
  adminGrowthSubtitle: 'Daily uploaded volume across Drive, Locker, and Trash',
  adminWindow7d: '7D',
  adminWindow14d: '14D',
  adminWindow30d: '30D',
  adminVaultDistribution: 'Vault Distribution',
  adminVaultDistributionSub: 'Standard Drive vs Private Locker & Trash',
  adminTotalUsedLabel: 'Total Used',
  adminCategoryBreakdown: 'Storage by File Category',
  adminCategoryBreakdownSub: 'Distribution across all Drive, Locker, and Trash uploads',
  adminTopConsumers: 'Top Storage Consumers',
  adminTopConsumersSub: 'Select any consumer row to inspect profile details and files',
  adminActivityTitle: 'Live Platform Activity',
  adminActivitySubtitle: 'Real-time timeline of new accounts, file uploads, locker locks, trash, and suspensions.',
  adminActivityFilterAll: 'All Events',
  adminActivityFilterUploads: 'Uploads',
  adminActivityFilterUsers: 'New Users',
  adminActivityFilterLocker: 'Locker',
  adminActivityFilterModeration: 'Trash & Bans',
  adminActivityEmpty: 'No activity recorded for this filter yet.',
  adminEventJoined: 'Joined Flash Cloud',
  adminEventBanned: 'Account suspended',
  adminEventUploaded: 'Uploaded file',
  adminEventTrashed: 'Moved to Trash',
  adminEventLocker: 'Secured in Locker',
  adminAuditTitle: 'Files Audit & Cleanup',
  adminAuditSubtitle: 'Inspect, preview, download, or permanently purge files and platform Trash.',
  adminAuditSearchPlaceholder: 'Search file name, owner, email...',
  adminScopeAll: 'Scope: All Files',
  adminScopeDrive: 'Standard Drive',
  adminScopeLocker: 'Private Locker',
  adminScopeTrash: 'Trash',
  adminScopePhotos: 'Photos Only',
  adminScopeVideos: 'Videos Only',
  adminScopeDocuments: 'Documents Only',
  adminColFile: 'File',
  adminColOwner: 'Owner',
  adminColLocation: 'Location',
  adminColSize: 'Size',
  adminColUpdated: 'Updated',
  adminCleanTrashBtn: 'Clean Up Trash',
  adminDeleteSelectedBtn: 'Delete Selected',
  adminDeletingFiles: 'Deleting...',
  adminConfirmDeleteFilesTitle: 'Permanently delete selected files?',
  adminConfirmCleanTrashTitle: 'Empty all platform Trash?',
  adminConfirmDeleteSingleDesc: 'This permanently deletes the selected file records and their stored media from Flash Cloud and cannot be undone.',
  adminConfirmCleanTrashDesc: 'All trashed files across users will be permanently removed to free storage space.',
  adminConfirmDeleteBtn: 'Delete Permanently',
  adminNoFilesAudit: 'No files uploaded platform-wide yet',
  adminNoFilesMatchAudit: 'No files match this filter',
  adminCmdTitle: 'Quick Command Palette',
  adminCmdEmpty: 'No matching commands, users, or files.',
  adminCmdSectionActions: 'Quick Actions',
  adminCmdSectionNav: 'Navigate',
  adminCmdSectionUsers: 'Users',
  adminCmdSectionFiles: 'Files',
  adminCmdToggleTheme: 'Switch Console Theme',
  adminCmdToggleLang: 'Switch Language (EN / বাংলা)',
  adminCmdCleanTrash: 'Clean Up Platform Trash',
  adminInspectVaultUnlocked: 'Private Vault Unlocked',
  adminInspectTrashEmptyNotice: 'Inspecting deleted files and folders for',
  adminBackToAdminBtn: 'Back to Admin',
  adminUserPurgedBadge: 'User-Purged',
  adminTrashSubAll: 'All Trash',
  adminTrashSubUserPurged: 'User-Purged',
  adminRestoreToUserBtn: 'Restore to User',
  adminRestoreSelectedBtn: 'Restore Selected',
  adminRestoringFiles: 'Restoring...',
  adminEventUserPurged: 'purged from Trash',
  adminInspectUserPurgedNotice: 'Includes files the user deleted from Trash — only Admin can permanently erase them',
  adminDrawerPurgedLabel: 'User-Purged',
  adminSchemaBannerTitle: 'Database SQL update available (Sub-Admin, Admin PIN & Trash recovery)',
  adminSchemaBannerDesc:
    'Your live Supabase database needs the latest SQL update to enable Sub-Admin roles, Admin Login PIN persistence, and User-Purged Trash recovery. Existing features continue via fallback.',
  copyMigrationSqlBtn: 'Copy Update SQL',
  openSqlEditorBtn: 'Open SQL Editor',
  recheckSchemaBtn: 'Recheck',
  checkingSchemaBtn: 'Checking...',
  adminFilterAdmins: 'Admins',
  superAdminRoleLabel: 'Super Admin',
  subAdminRoleLabel: 'Sub-Admin',
  subAdminVerifiedBadge: 'Verified Sub-Admin',
  makeSubAdminBtn: 'Make Sub-Admin',
  revokeSubAdminBtn: 'Remove Sub-Admin',
  confirmMakeSubAdminTitle: 'Grant Sub-Admin access to',
  confirmRevokeSubAdminTitle: 'Remove Sub-Admin access from',
  confirmMakeSubAdminDesc:
    'Sub-Admins can inspect user workspaces, clean or restore Trash files, and ban or unban regular users. They cannot appoint Sub-Admins, ban admins, or change the Admin Login PIN.',
  confirmRevokeSubAdminDesc:
    'This account will return to regular user permissions and immediately lose Admin Portal access and its verified Admin seal.',
  adminEventSubAdminPromoted: 'appointed as Sub-Admin',
  subAdminApplying: 'Updating role...',
  changeAdminPinBtn: 'Change Admin PIN',
  changeAdminPinTitle: 'Change Admin Login PIN',
  changeAdminPinDesc:
    'Enter your current 6-character Admin Unlock PIN, then choose a new 6-character PIN using the keypad or keyboard.',
  currentAdminPinLabel: 'Current 6-char Admin PIN',
  newAdminPinLabel: 'New 6-char Admin PIN',
  confirmNewAdminPinLabel: 'Confirm new 6-char PIN',
  saveAdminPinBtn: 'Save New Admin PIN',
  adminPinUpdatedMsg:
    'Admin Login PIN updated! Super Admin & active Sub-Admins will use the new 6-character PIN on next login.',
  currentAdminPinWrongError: 'Current Admin PIN is incorrect.',
  adminPortalLockedTitle: 'Admin Portal Locked',
  adminPortalLockedDesc:
    'Enter your 6-character Admin PIN to resume this Admin Console page safely.',
  unlockAdminPortalBtn: 'Unlock Admin Portal',
};

const BN: Translations = {
  brandName: 'FLASH CLOUD',
  personalVault: 'ব্যক্তিগত ভল্ট',
  cancel: 'বাতিল',
  close: 'বন্ধ করুন',
  done: 'সম্পন্ন',
  create: 'তৈরি করুন',
  delete: 'মুছুন',
  deleteForever: 'স্থায়ীভাবে মুছুন',
  recover: 'পুনরুদ্ধার',
  download: 'ডাউনলোড',
  preview: 'প্রিভিউ',
  rename: 'নাম পরিবর্তন',
  copied: 'কপি হয়েছে',
  copy: 'কপি',
  back: 'পেছনে',
  saving: 'সংরক্ষণ হচ্ছে...',
  loadingApp: 'ফ্ল্যাশ ক্লাউড লোড হচ্ছে...',
  helpline: 'হেল্পলাইন',

  loginTab: 'লগ ইন',
  signupTab: 'নতুন অ্যাকাউন্ট',
  loginHeroHeadline: 'ফোল্ডারভিত্তিক আপনার ব্যক্তিগত ক্লাউড ভল্ট।',
  loginHeroSubheadline:
    'ছবি, ভিডিও ও জরুরি ডকুমেন্ট সুন্দরভাবে ফোল্ডারে সাজিয়ে রাখুন—সাথে থাকছে ৬-অক্ষরের পিন লকার ও নিরাপদ ট্র্যাশ পুনরুদ্ধার সুবিধা।',
  loginStageGallery: 'গ্যালারি',
  loginStagePhotosVideos: 'ছবি ও ভিডিও',
  loginStageMyFolders: 'আমার ফোল্ডার',
  loginStageSubfoldersHint: 'ফোল্ডার · গোছানো',
  loginStageSampleItems: '১৪টি ফাইল · আজ আপডেট',
  loginStageCloudUpload: 'প্রাইভেট লকার',
  loginStagePrivateVault: '৬-অক্ষরের পিন সুরক্ষা',
  loginStagePinLabel: 'পিন সুরক্ষিত',
  orbitFoldersTab: 'ফোল্ডার',
  orbitGalleryTab: 'গ্যালারি',
  orbitLockerTab: 'লকার',
  highlight1Title: '০১. Google যাচাইকৃত লগইন',
  highlight1Desc: 'পাসওয়ার্ড ছাড়াই Gmail দিয়ে নিরাপদ প্রবেশ; ফ্ল্যাশ ক্লাউড কখনো আপনার Google পাসওয়ার্ড রাখে না।',
  highlight2Title: '০২. প্রাইভেট লকার পিন',
  highlight2Desc: 'গুরুত্বপূর্ণ ফোল্ডার ও ফাইল ৬-অক্ষরের গোপন পিনের মাধ্যমে আলাদা সুরক্ষায় রাখুন।',
  highlight3Title: '০৩. নিরাপদ ট্র্যাশ ও হেল্পলাইন',
  highlight3Desc: 'ভুল করে মুছে ফেলা ফাইল ট্র্যাশ থেকে ফিরিয়ে আনুন, সাথে সরাসরি হেল্পলাইন সহায়তা।',
  welcomeBack: 'স্বাগতম',
  welcomeBackSub: 'একবার Gmail দিয়ে লগ ইন করলেই ৩০ দিন পর্যন্ত স্বয়ংক্রিয়ভাবে লগ ইন থাকবে।',
  createAccountTitle: 'নতুন ভল্ট অ্যাকাউন্ট খুলুন',
  createAccountSub: 'একটি ইউনিক ইউজারনেম ও ফোন নম্বর দিন, এরপর Gmail দিয়ে যাচাই সম্পন্ন করুন।',
  usernameLabel: 'ইউজারনেম',
  usernamePlaceholder: 'আপনার ইউজারনেম লিখুন',
  usernameClaimGuarantee: 'যাচাইয়ের পর আপনার ইউজারনেম স্থায়ীভাবে শুধু আপনার Gmail-এর জন্য সংরক্ষিত থাকবে।',
  phoneLabel: 'ফোন নম্বর',
  phonePlaceholder: '+880 1711-000111',
  signInWithGmail: 'Gmail দিয়ে লগ ইন করুন',
  createAccountWithGmail: 'Gmail দিয়ে এগিয়ে যান',
  signingInGmail: 'সাইন ইন হচ্ছে...',
  creatingAccountGmail: 'অ্যাকাউন্ট তৈরি হচ্ছে...',
  newHerePrompt: 'নতুন ব্যবহারকারী?',
  createAccountLink: 'নতুন অ্যাকাউন্ট খুলুন',
  alreadyHaveAccountPrompt: 'আগেই অ্যাকাউন্ট আছে?',
  loginLink: 'লগ ইন করুন',
  trustRow1Title: 'পাসওয়ার্ডবিহীন Google যাচাই — আপনার Gmail পাসওয়ার্ড কখনোই শেয়ার হয় না',
  trustRow2Title: 'শুধু আপনার অ্যাকাউন্টে সীমাবদ্ধ ফাইল ও ৬-অক্ষরের প্রাইভেট লকার পিন',
  trustRow3Title: 'মুছে ফেলা ফাইল ট্র্যাশ থেকে পুনরুদ্ধার ও সরাসরি হেল্পলাইন সহায়তা',
  privateVaultSynced: 'আপনার Gmail-এর সাথে নিরাপদে সিঙ্ক করা',
  switchToCreateAccountArrow: 'নতুন অ্যাকাউন্টে যান →',
  iframeNotice: 'এমবেডেড প্রিভিউয়ের ভেতর Google লগইন খোলে না — নতুন ট্যাবে খুলুন।',
  openGmailNewTab: 'নতুন ট্যাবে Gmail লগইন',
  previewWorkspaceDemo: 'ডেমো দেখুন',
  setupKeysMissingShort: 'এই সাইটে Supabase কী এখনো যুক্ত করা হয়নি।',
  setupSqlMissingShort: 'ডাটাবেস SQL টেবিল এখনো তৈরি করা হয়নি।',
  setupGuideButton: 'সেটআপ গাইড ও SQL',
  copyUrlButton: 'URL কপি করুন',
  vercelRedirectHelpBtn: 'লগইনে Vercel পেজে নিয়ে যাচ্ছে?',
  previewOauthNotice:
    'আপনি একটি Vercel প্রিভিউ লিংক খুলেছেন। অন্য ডিভাইসে যেন Vercel লগইন না চায়, তাই Gmail সাইন ইন সরাসরি https://flash-cloud.vercel.app-এ ফিরে যাবে।',
  openMainSiteBtn: 'মূল সাইটে যান',
  setupModalTitle: 'Supabase সেটআপ ও OAuth লগইন চেক',
  setupStep3Title: '০৩. Google প্রোভাইডার ও Vercel লগইন সমাধান',
  setupStep3Subtitle:
    'অন্য ডিভাইস থেকে Gmail লগইন বা অ্যাকাউন্ট খোলার সময় যেন vercel.com/login পেজে না যায়, তার জন্য Supabase-এ নিচের মূল ডোমেইন সেট করুন।',
  setupOpenGoogleProviderBtn: 'Google প্রোভাইডার',
  setupOpenUrlConfigBtn: 'URL কনফিগ খুলুন',
  setupCurrentOriginLabel: 'বর্তমান ব্রাউজার URL',
  setupOAuthTargetLabel: 'OAuth রিটার্ন URL (সক্রিয়)',
  setupPreviewBadge: 'Vercel প্রিভিউ',
  setupProdBadge: 'মূল ডোমেইন',
  setupSiteUrlLabel: 'Supabase Site URL (পুরোনো -xxx.vercel.app প্রিভিউ লিংক সরিয়ে এটি দিন)',
  setupRedirectWildcardLabel: 'Supabase Redirect URLs — ধাপ ১ (ওয়াইল্ডকার্ড)',
  setupRedirectExactLabel: 'Supabase Redirect URLs — ধাপ ২ (ট্রেইলিং স্ল্যাশ)',
  setupVercelFixTitle: 'অন্য ডিভাইসে লগইন করলে কেন vercel.com/login আসে?',
  setupVercelFixDesc:
    'Gmail দিয়ে লগইনে Supabase আগে অ্যাকাউন্ট তৈরি করে, তারপর Redirect URL না মিললে Site URL-এ পাঠায়। সেখানে Vercel প্রিভিউ লিংক থাকলে অন্য ডিভাইসে Vercel পাসওয়ার্ড চায়।',
  setupVercelStep1:
    'উপরের "URL কনফিগ খুলুন" বাটনে গিয়ে Supabase-এর Site URL-এ https://flash-cloud.vercel.app বসান (প্রিভিউ লিংক নয়)।',
  setupVercelStep2:
    'Redirect URLs-এ https://flash-cloud.vercel.app/** এবং https://flash-cloud.vercel.app/ — এই দুটিই যোগ করে Save করুন।',
  setupVercelStep3:
    'সবসময় সবাইকে https://flash-cloud.vercel.app লিংক দিন (অথবা Vercel Settings থেকে Deployment Protection বন্ধ রাখুন)।',

  navGallery: 'গ্যালারি',
  navAudio: 'অডিও',
  navFiles: 'ফাইলস',
  navTrash: 'ট্র্যাশ',
  navFavourite: 'প্রিয়',
  navLocker: 'লকার',
  recentLabel: 'সাম্প্রতিক',
  noRecentItems: 'এখনো কোনো সাম্প্রতিক ফাইল নেই',
  lockerOpenBadge: 'খোলা',
  lockerPinBadge: 'পিন',
  uploadButton: 'আপলোড',
  backToAdmin: 'অ্যাডমিনে ফিরুন',
  backToDevPortal: 'ডেভেলপার পোর্টালে ফিরুন',
  signOut: 'সাইন আউট',
  closeMenu: 'মেনু বন্ধ করুন',
  openMenu: 'নেভিগেশন মেনু খুলুন',
  emailShortLabel: 'ইমেইল:',
  phoneShortLabel: 'ফোন:',
  notProvided: 'দেওয়া হয়নি',
  languageLabel: 'ভাষা',
  themesLabel: 'থিমস',
  themeFladePurple: 'Flade Purple',
  themeEcube: 'Ecube',
  themeDefaultBadge: 'ডিফল্ট',
  themeActiveBadge: 'সক্রিয়',
  themeSoonBadge: 'শীঘ্রই',
  themeUpcomingMidnight: 'Midnight Neon',
  themeUpcomingOcean: 'Ocean Breeze',
  themeUpcomingSunset: 'Sunset Rose',

  searchPlaceholder: 'ফাইল খুঁজুন...',
  clearSearch: 'খোঁজা বাতিল করুন',
  backToAllFiles: 'সব ফাইলে ফিরুন',
  backToLockerRoot: 'লকারের মূল অংশে ফিরুন',
  createNewFolder: 'নতুন ফোল্ডার তৈরি করুন',
  newFolder: 'নতুন ফোল্ডার',
  privateVaultUnlocked: 'প্রাইভেট ভল্ট খোলা আছে',
  lockVault: 'ভল্ট লক করুন',
  emptyTrash: 'ট্র্যাশ খালি করুন',
  trashInfoBar: 'মুছে ফেলা ফাইল ও ফোল্ডার পুনরুদ্ধার বা স্থায়ীভাবে মুছে ফেলার আগ পর্যন্ত এখানে থাকে।',
  allMedia: 'সব মিডিয়া',
  photos: 'ছবি',
  videos: 'ভিডিও',
  audioTabLabel: 'অডিও',
  audioSectionHint: 'শুধু অডিও ফাইল',
  addFilesAria: 'ফাইল যোগ করুন',
  uploadToCloudTitle: 'ক্লাউডে ফাইল আপলোড করুন',

  filterPrefix: 'ফিল্টার:',
  sortHeader: 'ফাইল সাজান',
  sortNewest: 'সর্বশেষ আপলোড',
  sortNewestShort: 'নতুন',
  sortNewestHint: 'সাম্প্রতিক আপলোড আগে',
  sortOldest: 'পুরনো আপলোড',
  sortOldestShort: 'পুরনো',
  sortOldestHint: 'আগের আপলোড আগে',
  sortLargest: 'সবচেয়ে বড় ফাইল',
  sortLargestShort: 'বড়',
  sortLargestHint: 'বড় আকারের ফাইল আগে',
  sortSmallest: 'সবচেয়ে ছোট ফাইল',
  sortSmallestShort: 'ছোট',
  sortSmallestHint: 'ছোট আকারের ফাইল আগে',

  storedInPrivateLocker: 'প্রাইভেট লকারে সংরক্ষিত',
  openFolder: 'ফোল্ডার খুলুন',
  transferFolder: 'ফোল্ডার পরিবর্তন',
  moveOutOfLocker: 'লকার থেকে সরান',
  moveToLocker: 'লকারে নিন',
  addToFavourite: 'প্রিয়তে রাখুন',
  unfavourite: 'প্রিয় থেকে সরান',
  permanentDelete: 'স্থায়ীভাবে মুছুন',
  itemsShort: 'আইটেম',
  totalItemsLabel: 'মোট আইটেম :',
  updatedLabel: 'আপডেট :',

  lockedTitle: 'প্রাইভেট লকার লক করা আছে',
  lockedDesc: 'আপনার সুরক্ষিত ফাইল ও ফোল্ডার দেখতে ৬-অক্ষরের পিন দিন।',
  unlockLockerBtn: 'লকার আনলক করুন',
  createLockerPinBtn: 'লকার পিন তৈরি করুন',
  emptySearchTitle: 'মিল থাকা কোনো ফাইল পাওয়া যায়নি',
  emptySearchDesc: 'অন্য কোনো শব্দ দিয়ে খুঁজুন অথবা সার্চ ফিল্টার মুছুন।',
  emptyGalleryTitle: 'এখনো কোনো ছবি বা ভিডিও নেই',
  emptyGalleryDesc: 'ছবি বা ভিডিও আপলোড করলে সেগুলো স্বয়ংক্রিয়ভাবে এখানে দেখা যাবে।',
  emptyAudioTitle: 'এখনো কোনো অডিও ফাইল নেই',
  emptyAudioDesc: 'MP3, WAV, FLAC, M4A বা ভয়েস রেকর্ডিং আপলোড করলে সেগুলো স্বয়ংক্রিয়ভাবে এখানে দেখা যাবে।',
  playAudioBtn: 'চালান',
  pauseAudioBtn: 'বিরতি',
  loadingAudioLabel: 'লোড হচ্ছে...',
  audioInlineError: 'চালাতে প্রিভিউ খুলুন বা ডাউনলোড করুন',
  emptyTrashTitle: 'ট্র্যাশ খালি',
  emptyTrashDesc: 'মুছে ফেলা ফোল্ডার ও ফাইল পুনরুদ্ধার বা স্থায়ীভাবে মুছে ফেলার জন্য এখানে থাকবে।',
  emptyFavTitle: 'এখনো কোনো প্রিয় আইটেম নেই',
  emptyFavDesc: 'যেকোনো ফাইল, ছবি, ভিডিও বা ফোল্ডারের তারকা চিহ্নে ক্লিক করে এখানে সংরক্ষণ করুন।',
  emptyLockerFolderTitle: 'এই লক করা ফোল্ডারটি খালি',
  emptyLockerRootTitle: 'প্রাইভেট লকার খালি',
  emptyLockerDesc: 'এখানে গোপন ফাইল আপলোড করুন, নতুন লক করা ফোল্ডার তৈরি করুন অথবা যেকোনো আইটেমের মেনু থেকে "লকারে নিন" বেছে নিন।',
  emptyFolderTitle: 'এই ফোল্ডারটি খালি',
  emptyFolderDesc: 'এই ফোল্ডারের ভেতরে ফাইল আপলোড করুন বা নতুন সাবফোল্ডার তৈরি করুন।',
  emptyRootTitle: 'এখনো কোনো ফোল্ডার নেই',
  emptyRootDesc: 'সব ফাইল সুন্দরভাবে সাজিয়ে রাখতে প্রথমে একটি ফোল্ডার তৈরি করুন বা ফাইল আপলোড করুন।',
  createFolderBtn: 'ফোল্ডার তৈরি করুন',
  uploadFilesBtn: 'ফাইল আপলোড করুন',

  emptyTrashConfirmTitle: 'ট্র্যাশ খালি করবেন?',
  emptyTrashConfirmMsg: 'ট্র্যাশের সব আইটেম স্থায়ীভাবে মুছে যাবে এবং আর ফিরিয়ে আনা যাবে না।',
  moveFolderTrashMsg: 'আপনি কি এই ফোল্ডারটি ট্র্যাশে পাঠাতে চান? পরে ট্র্যাশ থেকে পুনরুদ্ধার করতে পারবেন।',
  moveFileTrashMsg: 'আপনি কি এই ফাইলটি ট্র্যাশে পাঠাতে চান? পরে ট্র্যাশ থেকে পুনরুদ্ধার করতে পারবেন।',
  permDeleteFolderMsg: 'এই ফোল্ডার ও এর ভেতরের সব ফাইল স্থায়ীভাবে মুছে যাবে এবং ফিরিয়ে আনা যাবে না।',
  permDeleteFileMsg: 'এই ফাইলটি ফ্ল্যাশ ক্লাউড থেকে স্থায়ীভাবে মুছে যাবে এবং পুনরুদ্ধার করা যাবে না।',
  newLockedFolderTitle: 'নতুন লক করা ফোল্ডার তৈরি করুন',
  newFolderTitle: 'নতুন ফোল্ডার তৈরি করুন',
  folderNameLabel: 'ফোল্ডারের নাম',
  createFolderSubmit: 'ফোল্ডার তৈরি করুন',
  renameFolderTitle: 'ফোল্ডারের নাম পরিবর্তন',
  renameFileTitle: 'ফাইলের নাম পরিবর্তন',
  newNameLabel: 'নতুন নাম',
  saveNameSubmit: 'নাম সংরক্ষণ করুন',

  uploadModalLockerTitle: 'প্রাইভেট লকারে আপলোড করুন',
  uploadModalCloudTitle: 'ফ্ল্যাশ ক্লাউডে আপলোড করুন',
  lockerDestinationLabel: 'লকারের ফোল্ডার',
  destinationFolderLabel: 'গন্তব্য ফোল্ডার',
  chooseExisting: 'আগের ফোল্ডার বাছাই',
  newFolderPlaceholder: 'নতুন ফোল্ডারের নাম লিখুন...',
  lockerVaultRoot: 'লকার ভল্ট (মূল)',
  dropFilesPrompt: 'ছবি, ভিডিও বা ডকুমেন্ট এখানে ছাড়ুন',
  maxUploadSubtitle: 'প্রতি ফাইল সর্বোচ্চ ১০০ MB · মোট সাইজ আনলিমিটেড',
  maxUploadWarning: '১০০ MB পর্যন্ত ফাইলগুলো অটোমেটিক কিউতে যোগ হবে; ১০০ MB-এর বড় ফাইলগুলো বাদ দেওয়া হবে।',
  chooseFilesBtn: 'ফাইল বাছাই করুন',
  finalizing: 'সম্পন্ন হচ্ছে...',
  uploadingLabel: 'আপলোড হচ্ছে...',
  calculatingEta: 'সময় হিসাব হচ্ছে...',
  queuedLabel: 'অপেক্ষমান',
  estimatedSpeedPrefix: 'সম্ভাব্য গতি',
  speedSourceRecent: 'আগের গতি',
  speedSourceNetwork: 'নেটওয়ার্ক',
  skipDuplicatesBtn: 'ডুপ্লিকেট বাদ দিন',
  uploadAnywayBtn: 'তবুও আপলোড করুন',
  alreadyUploadedBadge: 'আগেই আপলোড করা',
  duplicateLockerLocation: 'প্রাইভেট লকার',
  duplicateDriveLocation: 'ড্রাইভ',
  duplicateConfirmedNotice: 'ডুপ্লিকেট ফাইল পুনরায় আপলোডের জন্য অনুমোদিত হয়েছে।',
  duplicateConfirmRequiredError: 'আপলোড করার আগে উপরে "ডুপ্লিকেট বাদ দিন" অথবা "তবুও আপলোড করুন" বাছাই করুন।',
  chooseOneFileError: 'আপলোডের জন্য অন্তত একটি ফাইল বাছাই করুন।',
  couldNotCreateFolder: 'ফোল্ডার তৈরি করা যায়নি',
  uploadFailed: 'আপলোড ব্যর্থ হয়েছে',
  addMoreFilesBtn: 'আরও যোগ করুন',
  clearQueueBtn: 'সব মুছুন',
  batchProgressLabel: 'সামগ্রিক আপলোড অগ্রগতি',
  pageDropTitle: 'আপলোড করতে যেকোনো জায়গায় যত খুশি ফাইল ছাড়ুন',
  pageDropSubtitleLocker: 'ফাইলগুলো আপনার প্রাইভেট লকার আপলোড তালিকায় যোগ হবে',
  pageDropSubtitleCloud: 'ফাইলগুলো সরাসরি ফ্ল্যাশ ক্লাউড আপলোড তালিকায় খুলে যাবে',
  maxBatchSubtitle: 'প্রতি ফাইল সর্বোচ্চ ১০০ MB · মোট সাইজ ও ফাইল সংখ্যা আনলিমিটেড',

  previewUnavailableImg: 'এই মুহূর্তে ছবির প্রিভিউ লোড করা যায়নি।',
  retryPreview: 'আবার চেষ্টা করুন',
  previewUnavailableDoc: 'এই ফাইল ফরম্যাটের প্রিভিউ দেখানো যাচ্ছে না। দেখতে ফাইলটি ডাউনলোড করুন।',
  downloadFileBtn: 'ফাইল ডাউনলোড করুন',
  prevMedia: 'আগের ফাইল',
  nextMedia: 'পরের ফাইল',
  mediaFilmstripLabel: 'ফোল্ডারের ফাইল তালিকা',
  videoLabel: 'ভিডিও',
  resetZoom: 'রিসেট',
  resetZoomAria: 'জুম ১x-এ রিসেট করুন',
  rotateFileAria: 'ফাইল ৯০° ঘোরান',
  loadingPreview: 'প্রিভিউ লোড হচ্ছে...',
  codecUnsupportedTitle: 'আপনার ব্রাউজার এই মিডিয়া কোডেক সরাসরি চালাতে পারছে না',
  codecUnsupportedDesc: 'আপনার ডিভাইসের মিডিয়া প্লেয়ারে চালাতে ফাইলটি ডাউনলোড করুন।',
  officePreviewNote: 'অফিস বা প্যাকেজ ফাইল দেখতে ডাউনলোড করে আপনার ডিভাইসের অ্যাপে খুলুন।',
  archiveContentsTitle: 'আর্কাইভের ভেতরের ফাইল',
  archiveEmptyOrEncrypted: 'ফাঁকা অথবা এনক্রিপ্টেড আর্কাইভ — আনজিপ করতে ডাউনলোড করুন।',
  archiveZip64Notice: 'বড় ZIP64 আর্কাইভ — সব ফাইল দেখতে ডিভাইসে ডাউনলোড করুন।',
  previewTruncatedNote: 'দ্রুত প্রিভিউয়ের জন্য প্রথম ৫১২ KB দেখানো হচ্ছে। পুরো ফাইল পেতে ডাউনলোড করুন।',
  formattedViewBtn: 'ফরম্যাটেড',
  rawViewBtn: 'র টেক্সট',
  copyTextBtn: 'টেক্সট কপি',
  renderGraphicBtn: 'ছবি',
  sourceViewBtn: 'সোর্স',

  moveOutOfLockerTitle: 'লকার থেকে সরান',
  transferToFolderTitle: 'ফোল্ডারে স্থানান্তর করুন',
  transferLockerSubtitle: 'প্রাইভেট লকার -> একটি সাধারণ ফোল্ডার বাছাই করুন',
  currentFolderPrefix: 'বর্তমান ফোল্ডার:',
  unassigned: 'নির্ধারিত নয়',
  chooseDestFolder: 'গন্তব্য ফোল্ডার বাছাই করুন',
  hideNewFolder: 'নতুন ফোল্ডার লুকান',
  noUnlockedFolders: 'এখনো কোনো সাধারণ ফোল্ডার নেই। ফাইলটি সরাতে উপরে নতুন ফোল্ডার তৈরি করুন।',
  currentBadge: 'বর্তমান',
  movingBtn: 'সরানো হচ্ছে...',
  transferringBtn: 'স্থানান্তর হচ্ছে...',
  moveOutBtn: 'সরিয়ে নিন',
  transferBtn: 'স্থানান্তর করুন',
  errChooseUnlockedFolder: 'অনুগ্রহ করে একটি সাধারণ ফোল্ডার বাছাই বা তৈরি করুন।',
  errChooseDiffFolder: 'অনুগ্রহ করে ভিন্ন একটি গন্তব্য ফোল্ডার বাছাই করুন।',
  errCouldNotTransfer: 'ফাইল স্থানান্তর করা যায়নি',

  selectItems: 'সিলেক্ট',
  cancelSelection: 'বাতিল',
  selectAll: 'সব সিলেক্ট',
  deselectAll: 'মুছুন',
  moveSelectedFolder: 'সরান',
  bulkTrashConfirmMsg: 'বাছাই করা আইটেমগুলো কি ট্র্যাশে পাঠাতে চান? পরে ট্র্যাশ থেকে পুনরুদ্ধার করতে পারবেন।',
  bulkPermDeleteConfirmMsg: 'বাছাই করা আইটেম ও এর ভেতরের সব ফাইল স্থায়ীভাবে মুছবেন? এটি আর ফিরিয়ে আনা যাবে না।',
  bulkTransferSubtitle: 'বাছাই করা ফাইলগুলোর জন্য গন্তব্য ফোল্ডার বাছাই করুন',

  createLockerPinTitle: 'লকার পিন তৈরি করুন',
  unlockPrivateLockerTitle: 'প্রাইভেট লকার আনলক করুন',
  setupPinDesc: 'নিচের ফ্ল্যাশ ক্লাউড কিপ্যাড দিয়ে ৬-অক্ষরের গোপন পিন সেট করুন।',
  unlockPinDesc: 'নিচের কিপ্যাড ব্যবহার করে আপনার ৬-অক্ষরের লকার পিন দিন।',
  sixCharPinLabel: '৬-অক্ষরের পিন',
  confirmPinLabel: 'পুনরায় ৬-অক্ষরের পিন দিন',
  keypadBrand: 'ফ্ল্যাশ ক্লাউড কিপ্যাড',
  clearBtn: 'মুছুন',
  checkingBtn: 'যাচাই হচ্ছে...',
  setPinAndOpenBtn: 'পিন সেট করে খুলুন',
  unlockVaultBtn: 'ভল্ট আনলক করুন',
  nextPinBarLabel: 'পরবর্তী',
  pinMismatchError: 'দুটি পিন মেলেনি। একই ৬-অক্ষরের পিন দুবার লিখুন।',
  tooManyAttemptsError: 'অনেকবার ভুল পিন দেওয়া হয়েছে। অনুগ্রহ করে ৩০ সেকেন্ড পর আবার চেষ্টা করুন।',
  incorrectPinError: 'ভুল পিন। আপনার ৬-অক্ষরের লকার পিনটি দিন।',
  unableToVerifyPin: 'লকার পিন যাচাই করা যায়নি।',

  helplineTitle: 'ফ্ল্যাশ ক্লাউড হেল্পলাইন',
  emailSentTitle: 'ইমেইল সফলভাবে পাঠানো হয়েছে',
  sendAnotherMessage: 'আরেকটি বার্তা পাঠান',
  helplineEmailToLabel: 'হেল্পলাইন ইমেইল (প্রাপক)',
  fromGmailLabel: 'প্রেরক (আপনার Gmail):',
  signInToSendDirect: 'সরাসরি ফ্ল্যাশ ক্লাউড থেকে পাঠাতে আপনার Gmail দিয়ে সাইন ইন করুন, অথবা নিচ থেকে ইমেইল অ্যাপ খুলুন।',
  confirmSendTitle: 'এই ইমেইলটি পাঠাতে নিশ্চিত করুন',
  subjectLabel: 'বিষয়',
  subjectPlaceholder: 'সংক্ষিপ্ত বিষয় লিখুন...',
  yourMessageLabel: 'আপনার বার্তা',
  messagePlaceholder: 'আপনার সমস্যাটি এখানে লিখুন...',
  sendingBtn: 'পাঠানো হচ্ছে...',
  confirmAndSendBtn: 'নিশ্চিত করে পাঠান',
  sendEmailBtn: 'ইমেইল পাঠান',
  openEmailAppBtn: 'ইমেইল অ্যাপ খুলুন',
  writeMessageError: 'পাঠানোর আগে অনুগ্রহ করে আপনার বার্তাটি লিখুন।',
  sendEmailError: 'এই মুহূর্তে ইমেইল পাঠানো যায়নি।',
  defaultHelplineSubject: 'ফ্ল্যাশ ক্লাউড হেল্পলাইন সহায়তা',

  suspendedBadge: 'স্থগিত',
  accountSuspendedTitle: 'অ্যাকাউন্ট স্থগিত করা হয়েছে',
  accountSuspendedDesc: 'অ্যাডমিনিস্ট্রেটর আপনার ফ্ল্যাশ ক্লাউড অ্যাক্সেস স্থগিত করেছেন। এই অ্যাকাউন্টের জন্য আপলোড, ডাউনলোড এবং ড্রাইভ অ্যাক্সেস বন্ধ রয়েছে।',
  suspendedOnLabel: 'স্থগিতের তারিখ',
  supportMailLabel: 'সহায়তা ইমেইল',
  contactHelplineBtn: 'হেল্পলাইনে যোগাযোগ করুন',
  appealNotePrefix: 'আপনার অ্যাকাউন্ট পুনরায় চালুর জন্য সরাসরি যোগাযোগ করুন:',

  adminConsoleSubtitle: 'অ্যাডমিন কনসোল',
  adminWorkspaceSection: 'ওয়ার্কস্পেস',
  adminNavUsers: 'ব্যবহারকারী ও তালিকা',
  adminNavUsersShort: 'ব্যবহারকারী',
  adminNavAnalytics: 'স্টোরেজ বিশ্লেষণ',
  adminNavAnalyticsShort: 'বিশ্লেষণ',
  adminNavActivity: 'লাইভ অ্যাক্টিভিটি',
  adminNavActivityShort: 'অ্যাক্টিভিটি',
  adminNavFiles: 'ফাইল অডিট ও ক্লিনআপ',
  adminNavFilesShort: 'ফাইল',
  adminRecentUploadersLabel: 'সর্বশেষ আপলোডার',
  adminNoRecentUploaders: 'এখনো কোনো আপলোড নেই',
  adminActiveInspection: 'সক্রিয় পর্যবেক্ষণ',
  adminVerifiedBadge: 'ভেরিফায়েড অ্যাডমিন',
  adminReturnDrive: 'ড্রাইভে ফিরে যান',
  adminExitPortal: 'পোর্টাল ছাড়ুন',
  adminPortalTitle: 'অ্যাডমিন পোর্টাল',
  adminCommandPlaceholder: 'কমান্ড, ব্যবহারকারী বা ফাইল খুঁজুন...',
  adminCommandShortcut: 'Ctrl K',
  adminThemeLight: 'লাইট থিম',
  adminThemeDark: 'ডার্ক থিম',
  adminKpiTotalUsers: 'মোট ব্যবহারকারী',
  adminKpiPlatformStorage: 'প্ল্যাটফর্ম স্টোরেজ',
  adminKpiStoredFiles: 'মোট সংরক্ষিত ফাইল',
  adminKpiSuspendedAccounts: 'স্থগিত অ্যাকাউন্ট',
  adminKpiRealtimeEnforcement: 'রিয়েল-টাইম নিয়ন্ত্রণ',
  adminActiveShort: 'সক্রিয়',
  adminBannedShort: 'ব্যানড',
  adminLockedShort: 'লক করা',
  adminDriveLabel: 'সাধারণ ড্রাইভ',
  adminLockerLabel: 'প্রাইভেট লকার',
  adminTrashLabel: 'ট্র্যাশ',
  adminUsersTitle: 'নিবন্ধিত ব্যবহারকারী',
  adminUsersSubtitle: 'দ্রুত বিস্তারিত দেখতে যেকোনো সারিতে ক্লিক করুন, বাল্ক অ্যাকশন নিন অথবা পুরো ড্রাইভ দেখুন।',
  adminExportCsv: 'CSV ডাউনলোড',
  adminExportedCsv: 'CSV ডাউনলোড সম্পন্ন',
  adminSearchUsersPlaceholder: 'ইউজারনেম, ইমেইল বা ফোন খুঁজুন...',
  adminFilterAll: 'সবাই',
  adminFilterActive: 'সক্রিয়',
  adminFilterBanned: 'ব্যানড',
  adminSortMostStorage: 'ক্রম: বেশি স্টোরেজ',
  adminSortNewestAccount: 'ক্রম: নতুন অ্যাকাউন্ট',
  adminSortUsernameAz: 'ক্রম: নাম (A-Z)',
  adminColAccount: 'অ্যাকাউন্ট',
  adminColContact: 'যোগাযোগ',
  adminColFilesFolders: 'ফাইল / ফোল্ডার',
  adminColStorageUsed: 'ব্যবহৃত স্টোরেজ',
  adminColStatus: 'অবস্থা',
  adminColActions: 'অ্যাকশন',
  adminInspectBtn: 'দেখুন',
  adminInspectDataBtn: 'ডাটা দেখুন',
  adminBanBtn: 'ব্যান করুন',
  adminUnbanBtn: 'আনব্যান',
  adminSelfBadge: 'অ্যাডমিন',
  adminNoUsersTitle: 'এখনো কোনো নিবন্ধিত ব্যবহারকারী নেই',
  adminNoUsersFilteredTitle: 'এই ফিল্টারে কোনো ব্যবহারকারী নেই',
  adminNoUsersDesc: 'Google দিয়ে নতুন অ্যাকাউন্ট তৈরি করলে এখানে দেখা যাবে।',
  adminNoUsersFilteredDesc: 'সব অ্যাকাউন্ট দেখতে সার্চ বা ফিল্টার পরিষ্কার করুন।',
  adminResetFilters: 'ফিল্টার রিসেট',
  adminSelectAll: 'সব বাছাই',
  adminClearSelection: 'বাতিল',
  adminBulkBan: 'বাছাইকৃত ব্যান',
  adminBulkUnban: 'বাছাইকৃত আনব্যান',
  adminBulkExport: 'বাছাইকৃত CSV',
  adminBulkUpdating: 'প্রক্রিয়া চলছে...',
  adminDrawerTitle: 'দ্রুত অ্যাকাউন্ট প্রিভিউ',
  adminDrawerOpenWorkspace: 'সম্পূর্ণ ওয়ার্কস্পেস খুলুন',
  adminDrawerRecentFiles: 'সাম্প্রতিক ফাইল',
  adminDrawerNoFiles: 'এই অ্যাকাউন্টে এখনো কোনো ফাইল নেই।',
  adminDrawerJoinedOn: 'যোগ দিয়েছেন',
  adminDrawerStorageSplit: 'স্টোরেজ বিভাজন',
  adminAnalyticsTitle: 'স্টোরেজ বিশ্লেষণ ও গ্রোথ',
  adminAnalyticsSubtitle: 'দৈনিক আপলোড, মোট স্টোরেজ বৃদ্ধি, ভল্ট বিভাজন এবং শীর্ষ ব্যবহারকারী।',
  adminGrowthTitle: 'আপলোড ও স্টোরেজ প্রবণতা',
  adminGrowthSubtitle: 'ড্রাইভ, লকার ও ট্র্যাশ জুড়ে দৈনিক আপলোড পরিমাণ',
  adminWindow7d: '৭ দিন',
  adminWindow14d: '১৪ দিন',
  adminWindow30d: '৩০ দিন',
  adminVaultDistribution: 'ভল্ট বিভাজন',
  adminVaultDistributionSub: 'সাধারণ ড্রাইভ বনাম প্রাইভেট লকার ও ট্র্যাশ',
  adminTotalUsedLabel: 'মোট ব্যবহৃত',
  adminCategoryBreakdown: 'ফাইলের ধরন অনুযায়ী স্টোরেজ',
  adminCategoryBreakdownSub: 'ড্রাইভ, লকার ও ট্র্যাশের সব আপলোডের হিসাব',
  adminTopConsumers: 'সর্বোচ্চ স্টোরেজ ব্যবহারকারী',
  adminTopConsumersSub: 'বিস্তারিত ও ফাইল দেখতে যেকোনো ব্যবহারকারী নির্বাচন করুন',
  adminActivityTitle: 'লাইভ প্ল্যাটফর্ম অ্যাক্টিভিটি',
  adminActivitySubtitle: 'নতুন অ্যাকাউন্ট, ফাইল আপলোড, লকার নিরাপত্তা, ট্র্যাশ ও ব্যানের রিয়েল-টাইম তালিকা।',
  adminActivityFilterAll: 'সব ঘটনা',
  adminActivityFilterUploads: 'আপলোড',
  adminActivityFilterUsers: 'নতুন ইউজার',
  adminActivityFilterLocker: 'লকার',
  adminActivityFilterModeration: 'ট্র্যাশ ও ব্যান',
  adminActivityEmpty: 'এই ফিল্টারে এখনো কোনো অ্যাক্টিভিটি নেই।',
  adminEventJoined: 'ফ্ল্যাশ ক্লাউডে যোগ দিয়েছেন',
  adminEventBanned: 'অ্যাকাউন্ট স্থগিত হয়েছে',
  adminEventUploaded: 'নতুন ফাইল আপলোড',
  adminEventTrashed: 'ট্র্যাশে পাঠানো হয়েছে',
  adminEventLocker: 'লকারে সুরক্ষিত হয়েছে',
  adminAuditTitle: 'ফাইল অডিট ও ক্লিনআপ',
  adminAuditSubtitle: 'প্ল্যাটফর্মের সব ফাইল দেখুন, ডাউনলোড করুন অথবা স্থায়ীভাবে মুছে জায়গা খালি করুন।',
  adminAuditSearchPlaceholder: 'ফাইলের নাম, মালিক বা ইমেইল খুঁজুন...',
  adminScopeAll: 'ফিল্টার: সব ফাইল',
  adminScopeDrive: 'সাধারণ ড্রাইভ',
  adminScopeLocker: 'প্রাইভেট লকার',
  adminScopeTrash: 'ট্র্যাশ',
  adminScopePhotos: 'শুধু ছবি',
  adminScopeVideos: 'শুধু ভিডিও',
  adminScopeDocuments: 'শুধু ডকুমেন্ট',
  adminColFile: 'ফাইল',
  adminColOwner: 'মালিক',
  adminColLocation: 'অবস্থান',
  adminColSize: 'আকার',
  adminColUpdated: 'আপডেট',
  adminCleanTrashBtn: 'সব ট্র্যাশ খালি করুন',
  adminDeleteSelectedBtn: 'বাছাইকৃত মুছুন',
  adminDeletingFiles: 'মুছে ফেলা হচ্ছে...',
  adminConfirmDeleteFilesTitle: 'বাছাইকৃত ফাইলগুলো স্থায়ীভাবে মুছবেন?',
  adminConfirmCleanTrashTitle: 'প্ল্যাটফর্মের সব ট্র্যাশ খালি করবেন?',
  adminConfirmDeleteSingleDesc: 'এতে বাছাই করা ফাইল ও সংরক্ষিত মিডিয়া স্থায়ীভাবে মুছে যাবে এবং আর ফেরত আনা যাবে না।',
  adminConfirmCleanTrashDesc: 'সব ব্যবহারকারীর ট্র্যাশে থাকা ফাইল স্থায়ীভাবে মুছে স্টোরেজ খালি করা হবে।',
  adminConfirmDeleteBtn: 'স্থায়ীভাবে মুছুন',
  adminNoFilesAudit: 'এখনো কোনো ফাইল আপলোড হয়নি',
  adminNoFilesMatchAudit: 'এই ফিল্টারে কোনো ফাইল পাওয়া যায়নি',
  adminCmdTitle: 'কুইক কমান্ড প্যালেট',
  adminCmdEmpty: 'মিলে যাওয়া কোনো কমান্ড, ব্যবহারকারী বা ফাইল পাওয়া যায়নি।',
  adminCmdSectionActions: 'দ্রুত অ্যাকশন',
  adminCmdSectionNav: 'নেভিগেশন',
  adminCmdSectionUsers: 'ব্যবহারকারী',
  adminCmdSectionFiles: 'ফাইল',
  adminCmdToggleTheme: 'ডার্ক / লাইট থিম পরিবর্তন',
  adminCmdToggleLang: 'ভাষা পরিবর্তন (EN / বাংলা)',
  adminCmdCleanTrash: 'প্ল্যাটফর্ম ট্র্যাশ পরিষ্কার করুন',
  adminInspectVaultUnlocked: 'প্রাইভেট ভল্ট আনলকড',
  adminInspectTrashEmptyNotice: 'মুছে ফেলা ফাইল ও ফোল্ডার দেখা হচ্ছে:',
  adminBackToAdminBtn: 'অ্যাডমিনে ফিরুন',
  adminUserPurgedBadge: 'ইউজার ডিলিটেড',
  adminTrashSubAll: 'সব ট্র্যাশ',
  adminTrashSubUserPurged: 'ইউজার ডিলিটেড',
  adminRestoreToUserBtn: 'ইউজারে ফেরত পাঠান',
  adminRestoreSelectedBtn: 'বাছাইকৃত ফেরত পাঠান',
  adminRestoringFiles: 'ফেরত পাঠানো হচ্ছে...',
  adminEventUserPurged: 'ট্র্যাশ থেকে স্থায়ীভাবে ডিলিট করেছেন',
  adminInspectUserPurgedNotice: 'এখানে ইউজারের ট্র্যাশ থেকে ডিলিট করা ফাইলও রয়েছে — শুধু অ্যাডমিন স্থায়ীভাবে মুছতে পারবেন',
  adminDrawerPurgedLabel: 'ইউজার ডিলিটেড',
  adminSchemaBannerTitle: 'ডাটাবেস SQL আপডেট প্রয়োজন (সাব-অ্যাডমিন, অ্যাডমিন পিন ও ট্র্যাশ রিকভারি)',
  adminSchemaBannerDesc:
    'আপনার লাইভ Supabase ডাটাবেসে সাব-অ্যাডমিন রোল, অ্যাডমিন লগইন পিন সংরক্ষণ এবং Admin Trash রিকভারি চালু করতে একবার আপডেট SQL রান করুন।',
  copyMigrationSqlBtn: 'আপডেট SQL কপি',
  openSqlEditorBtn: 'SQL এডিটর খুলুন',
  recheckSchemaBtn: 'আবার চেক করুন',
  checkingSchemaBtn: 'চেক হচ্ছে...',
  adminFilterAdmins: 'অ্যাডমিন',
  superAdminRoleLabel: 'সুপার অ্যাডমিন',
  subAdminRoleLabel: 'সাব-অ্যাডমিন',
  subAdminVerifiedBadge: 'ভেরিফায়েড সাব-অ্যাডমিন',
  makeSubAdminBtn: 'সাব-অ্যাডমিন দিন',
  revokeSubAdminBtn: 'সাব-অ্যাডমিন সরান',
  confirmMakeSubAdminTitle: 'সাব-অ্যাডমিন অ্যাক্সেস দেবেন:',
  confirmRevokeSubAdminTitle: 'সাব-অ্যাডমিন অ্যাক্সেস সরাবেন:',
  confirmMakeSubAdminDesc:
    'সাব-অ্যাডমিনরা ব্যবহারকারীর ওয়ার্কস্পেস দেখতে, ট্র্যাশ পরিষ্কার বা পুনরুদ্ধার করতে এবং সাধারণ ব্যবহারকারীকে ব্যান বা আনব্যান করতে পারবেন। তবে অন্যকে সাব-অ্যাডমিন দেওয়া, অ্যাডমিন ব্যান করা বা অ্যাডমিন লগইন পিন বদলাতে পারবেন না।',
  confirmRevokeSubAdminDesc:
    'এই অ্যাকাউন্টটি সাধারণ ব্যবহারকারী হয়ে যাবে এবং অ্যাডমিন পোর্টাল অ্যাক্সেস ও ভেরিফায়েড অ্যাডমিন ব্যাজ সাথে সাথে হারিয়ে ফেলবে।',
  adminEventSubAdminPromoted: 'সাব-অ্যাডমিন হিসেবে নিযুক্ত হয়েছেন',
  subAdminApplying: 'রোল আপডেট হচ্ছে...',
  changeAdminPinBtn: 'অ্যাডমিন পিন বদলান',
  changeAdminPinTitle: 'অ্যাডমিন লগইন পিন পরিবর্তন',
  changeAdminPinDesc:
    'প্রথমে আপনার বর্তমান ৬-অক্ষরের অ্যাডমিন আনলক পিন দিন, তারপর কিপ্যাড বা কীবোর্ড দিয়ে নতুন ৬-অক্ষরের পিন সেট করুন।',
  currentAdminPinLabel: 'বর্তমান ৬-অক্ষরের অ্যাডমিন পিন',
  newAdminPinLabel: 'নতুন ৬-অক্ষরের অ্যাডমিন পিন',
  confirmNewAdminPinLabel: 'পুনরায় নতুন পিন লিখুন',
  saveAdminPinBtn: 'নতুন অ্যাডমিন পিন সংরক্ষণ',
  adminPinUpdatedMsg:
    'অ্যাডমিন লগইন পিন পরিবর্তন হয়েছে! সুপার অ্যাডমিন ও সক্রিয় সাব-অ্যাডমিনরা পরবর্তীতে নতুন ৬-অক্ষরের পিন ব্যবহার করবেন।',
  currentAdminPinWrongError: 'বর্তমান অ্যাডমিন পিনটি সঠিক নয়।',
  adminPortalLockedTitle: 'অ্যাডমিন পোর্টাল লক করা আছে',
  adminPortalLockedDesc:
    'নিরাপত্তার জন্য এই অ্যাডমিন পেজ থেকে কাজ চালিয়ে যেতে আপনার ৬-অক্ষরের অ্যাডমিন পিন দিন।',
  unlockAdminPortalBtn: 'অ্যাডমিন পিন আনলক করুন',
};

const DICTIONARY: Record<AppLanguage, Translations> = {
  en: EN,
  bn: BN,
};

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  t: Translations;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  t: EN,
});

function readStoredLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return raw === 'bn' ? 'bn' : 'en';
  } catch {
    return 'en';
  }
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(readStoredLanguage);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang: setLangState, t: DICTIONARY[lang] }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

interface LanguageToggleProps {
  variant?: 'light' | 'onPurple' | 'onHeader' | 'sidebar';
  className?: string;
}

export function LanguageToggle({ variant = 'light', className = '' }: LanguageToggleProps) {
  const { lang, setLang, t } = useLanguage();

  if (variant === 'onHeader') {
    return (
      <div
        role="group"
        aria-label={t.languageLabel}
        data-testid="language-toggle"
        className={`inline-flex items-center p-0.5 rounded-full bg-white/15 ecube:bg-[#0C0C14]/8 border border-white/25 ecube:border-[#0C0C14]/20 backdrop-blur-xs shrink-0 ${className}`}
      >
        <button
          type="button"
          onClick={() => setLang('en')}
          aria-pressed={lang === 'en'}
          data-testid="lang-btn-en"
          className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            lang === 'en'
              ? 'bg-white text-[#5423B8] ecube:bg-white ecube:text-[#0C0C14] ecube:ring-1 ecube:ring-[#0C0C14]/25 shadow-xs'
              : 'text-white/90 hover:text-white ecube:text-[#0C0C14]/75 ecube:hover:text-[#0C0C14]'
          }`}
        >
          EN
        </button>
        <button
          type="button"
          onClick={() => setLang('bn')}
          aria-pressed={lang === 'bn'}
          data-testid="lang-btn-bn"
          className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            lang === 'bn'
              ? 'bg-white text-[#5423B8] ecube:bg-white ecube:text-[#0C0C14] ecube:ring-1 ecube:ring-[#0C0C14]/25 shadow-xs'
              : 'text-white/90 hover:text-white ecube:text-[#0C0C14]/75 ecube:hover:text-[#0C0C14]'
          }`}
        >
          বাংলা
        </button>
      </div>
    );
  }

  if (variant === 'onPurple') {
    return (
      <div
        role="group"
        aria-label={t.languageLabel}
        data-testid="language-toggle"
        className={`inline-flex items-center p-0.5 rounded-full bg-white/15 ecube:bg-[#0C0C14]/8 border border-white/25 ecube:border-[#0C0C14]/20 backdrop-blur-xs shrink-0 ${className}`}
      >
        <button
          type="button"
          onClick={() => setLang('en')}
          aria-pressed={lang === 'en'}
          data-testid="lang-btn-en"
          className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            lang === 'en'
              ? 'bg-white text-[#5423B8] ecube:bg-white ecube:text-[#0C0C14] ecube:ring-1 ecube:ring-[#0C0C14]/25 shadow-xs'
              : 'text-white/90 hover:text-white ecube:text-[#0C0C14]/75 ecube:hover:text-[#0C0C14]'
          }`}
        >
          EN
        </button>
        <button
          type="button"
          onClick={() => setLang('bn')}
          aria-pressed={lang === 'bn'}
          data-testid="lang-btn-bn"
          className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            lang === 'bn'
              ? 'bg-white text-[#5423B8] ecube:bg-white ecube:text-[#0C0C14] ecube:ring-1 ecube:ring-[#0C0C14]/25 shadow-xs'
              : 'text-white/90 hover:text-white ecube:text-[#0C0C14]/75 ecube:hover:text-[#0C0C14]'
          }`}
        >
          বাংলা
        </button>
      </div>
    );
  }

  if (variant === 'sidebar') {
    return (
      <div
        role="group"
        aria-label={t.languageLabel}
        data-testid="sidebar-language-toggle"
        className={`grid grid-cols-2 gap-1 p-1 rounded-full bg-white ecube:bg-[#E7E7EF] border border-[#DFD5FA] ecube:border-[#D2D2DE] shadow-xs ${className}`}
      >
        <button
          type="button"
          onClick={() => setLang('en')}
          aria-pressed={lang === 'en'}
          data-testid="sidebar-lang-en"
          className={`py-1.5 px-2.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            lang === 'en'
              ? 'bg-[#5423B8] ecube:bg-white text-white ecube:text-[#0C0C14] ecube:ring-1 ecube:ring-[#0C0C14]/25 shadow-xs'
              : 'text-[#4338CA] ecube:text-[#0C0C14]/75 hover:bg-[#F5F1FF] ecube:hover:bg-white/60 ecube:hover:text-[#0C0C14]'
          }`}
        >
          English
        </button>
        <button
          type="button"
          onClick={() => setLang('bn')}
          aria-pressed={lang === 'bn'}
          data-testid="sidebar-lang-bn"
          className={`py-1.5 px-2.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            lang === 'bn'
              ? 'bg-[#5423B8] ecube:bg-white text-white ecube:text-[#0C0C14] ecube:ring-1 ecube:ring-[#0C0C14]/25 shadow-xs'
              : 'text-[#4338CA] ecube:text-[#0C0C14]/75 hover:bg-[#F5F1FF] ecube:hover:bg-white/60 ecube:hover:text-[#0C0C14]'
          }`}
        >
          বাংলা
        </button>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={t.languageLabel}
      data-testid="language-toggle"
      className={`inline-flex items-center p-0.5 rounded-full bg-[#F3EEFE] ecube:bg-[#E7E7EF] border border-[#DFD5FA] ecube:border-[#D2D2DE] shrink-0 ${className}`}
    >
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        data-testid="lang-btn-en"
        className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          lang === 'en'
            ? 'bg-[#5423B8] ecube:bg-white text-white ecube:text-[#0C0C14] ecube:ring-1 ecube:ring-[#0C0C14]/25 shadow-xs'
            : 'text-[#4338CA] ecube:text-[#0C0C14]/75 hover:text-[#1E1B4B] ecube:hover:text-[#0C0C14]'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang('bn')}
        aria-pressed={lang === 'bn'}
        data-testid="lang-btn-bn"
        className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          lang === 'bn'
            ? 'bg-[#5423B8] ecube:bg-white text-white ecube:text-[#0C0C14] ecube:ring-1 ecube:ring-[#0C0C14]/25 shadow-xs'
            : 'text-[#4338CA] ecube:text-[#0C0C14]/75 hover:text-[#1E1B4B] ecube:hover:text-[#0C0C14]'
        }`}
      >
        বাংলা
      </button>
    </div>
  );
}

export function localizeValidationError(lang: AppLanguage, message?: string): string | undefined {
  if (!message) return undefined;
  if (lang === 'en') return message;
  const lower = message.toLowerCase();
  if (lower.includes('username')) {
    return message.includes('60')
      ? 'ইউজারনেম সর্বোচ্চ ৬০ অক্ষরের মধ্যে হতে হবে।'
      : 'অনুগ্রহ করে একটি ইউজারনেম লিখুন।';
  }
  if (lower.includes('phone')) {
    return lower.includes('valid')
      ? 'সঠিক ফোন নম্বর লিখুন (যেমন +880 1711-000111)।'
      : 'অনুগ্রহ করে আপনার ফোন নম্বর লিখুন।';
  }
  return message;
}

export function localizeLockerPinError(lang: AppLanguage, message: string): string {
  if (lang === 'en') return message;
  const lower = message.toLowerCase();
  if (lower.includes('space')) {
    return 'লকার পিনে কোনো ফাঁকা জায়গা (স্পেস) ব্যবহার করা যাবে না।';
  }
  if (lower.includes('exact') || lower.includes('6')) {
    return 'লকার পিন অবশ্যই ঠিক ৬ অক্ষরের হতে হবে।';
  }
  return message;
}

export function formatDeleteTitle(lang: AppLanguage, name: string, permanent = false): string {
  if (lang === 'bn') {
    return permanent ? `"${name}" স্থায়ীভাবে মুছবেন?` : `"${name}" মুছে ফেলবেন?`;
  }
  return permanent ? `Permanently delete "${name}"?` : `Delete "${name}"?`;
}

export function formatSearchResultsLabel(lang: AppLanguage, query: string): string {
  return lang === 'bn' ? `"${query}"-এর ফলাফল` : `Showing results for "${query}"`;
}

export function formatLockerActionContext(
  lang: AppLanguage,
  hasPin: boolean,
  action: 'lock' | 'unlock',
  itemName: string
): string {
  if (lang === 'bn') {
    if (!hasPin) {
      return `"${itemName}" প্রাইভেট ভল্টে নেওয়ার আগে ৬-অক্ষরের একটি লকার পিন তৈরি করুন।`;
    }
    return action === 'lock'
      ? `"${itemName}" প্রাইভেট লকারে নিতে আপনার ৬-অক্ষরের লকার পিন দিন।`
      : `"${itemName}" প্রাইভেট লকার থেকে বের করতে আপনার ৬-অক্ষরের লকার পিন দিন।`;
  }
  if (!hasPin) {
    return `Create a 6-character Locker PIN before moving "${itemName}" to your private vault.`;
  }
  return action === 'lock'
    ? `Enter your 6-character Locker PIN to transfer "${itemName}" to Private Locker.`
    : `Enter your 6-character Locker PIN to transfer "${itemName}" out of Private Locker.`;
}

export function localizeUploadNotice(lang: AppLanguage, notice: string): string {
  if (lang === 'en') return notice;
  const lower = notice.toLowerCase();
  if (lower.includes('telegram_bot_token') && lower.includes('telegram_channel_id')) {
    return 'ফাইলটি ফ্ল্যাশ ক্লাউড স্টোরেজে সংরক্ষিত হয়েছে, তবে টেলিগ্রাম সিঙ্কের জন্য সার্ভারে TELEGRAM_BOT_TOKEN এবং TELEGRAM_CHANNEL_ID সেট করা নেই।';
  }
  if (lower.includes('missing telegram_bot_token')) {
    return 'ফাইলটি ফ্ল্যাশ ক্লাউড স্টোরেজে সংরক্ষিত হয়েছে, তবে টেলিগ্রাম সিঙ্কের জন্য সার্ভারে TELEGRAM_BOT_TOKEN অনুপস্থিত।';
  }
  if (lower.includes('missing telegram_channel_id')) {
    return 'ফাইলটি ফ্ল্যাশ ক্লাউড স্টোরেজে সংরক্ষিত হয়েছে, তবে টেলিগ্রাম সিঙ্কের জন্য সার্ভারে TELEGRAM_CHANNEL_ID অনুপস্থিত।';
  }
  if (lower.includes('could not be reached')) {
    return 'ফাইলটি ফ্ল্যাশ ক্লাউড স্টোরেজে সংরক্ষিত হয়েছে, তবে এই মুহূর্তে টেলিগ্রাম সিঙ্ক সার্ভারে সংযোগ করা যায়নি।';
  }
  if (lower.includes('telegram sync failed:')) {
    const idx = notice.indexOf('Telegram sync failed:');
    const detail = idx >= 0 ? notice.slice(idx + 'Telegram sync failed:'.length).trim() : '';
    return detail
      ? `ফাইলটি ফ্ল্যাশ ক্লাউড স্টোরেজে সংরক্ষিত হয়েছে, তবে টেলিগ্রাম সিঙ্ক ব্যর্থ হয়েছে: ${detail}`
      : 'ফাইলটি ফ্ল্যাশ ক্লাউড স্টোরেজে সংরক্ষিত হয়েছে, তবে টেলিগ্রাম সিঙ্ক ব্যর্থ হয়েছে।';
  }
  if (lower.includes('temporary link could not be generated')) {
    return 'ফাইলটি ফ্ল্যাশ ক্লাউড স্টোরেজে সংরক্ষিত হয়েছে, তবে টেলিগ্রাম সিঙ্কের জন্য অস্থায়ী লিংক তৈরি করা যায়নি।';
  }
  return notice;
}

export function formatSelectedCount(lang: AppLanguage, count: number): string {
  return lang === 'bn' ? `${count}টি বাছাই করা` : `${count} selected`;
}

export function formatSelectedFilesSummary(lang: AppLanguage, count: number): string {
  return lang === 'bn'
    ? `${count}টি ফাইল বাছাই করা হয়েছে`
    : `${count} ${count === 1 ? 'file' : 'files'} selected`;
}

export function formatBulkDeleteTitle(
  lang: AppLanguage,
  count: number,
  permanent = false
): string {
  if (lang === 'bn') {
    return permanent
      ? `${count}টি আইটেম স্থায়ীভাবে মুছবেন?`
      : `${count}টি আইটেম ট্র্যাশে পাঠাবেন?`;
  }
  return permanent
    ? `Permanently delete ${count} ${count === 1 ? 'item' : 'items'}?`
    : `Move ${count} ${count === 1 ? 'item' : 'items'} to Trash?`;
}

export function formatBulkLockerContext(
  lang: AppLanguage,
  hasPin: boolean,
  action: 'lock' | 'unlock',
  count: number
): string {
  if (lang === 'bn') {
    if (!hasPin) {
      return `${count}টি আইটেম প্রাইভেট ভল্টে নেওয়ার আগে ৬-অক্ষরের একটি লকার পিন তৈরি করুন।`;
    }
    return action === 'lock'
      ? `${count}টি আইটেম প্রাইভেট লকারে নিতে আপনার ৬-অক্ষরের লকার পিন দিন।`
      : `${count}টি আইটেম প্রাইভেট লকার থেকে বের করতে আপনার ৬-অক্ষরের লকার পিন দিন।`;
  }
  if (!hasPin) {
    return `Create a 6-character Locker PIN before moving ${count} selected items to your private vault.`;
  }
  return action === 'lock'
    ? `Enter your 6-character Locker PIN to transfer ${count} selected items to Private Locker.`
    : `Enter your 6-character Locker PIN to transfer ${count} selected items out of Private Locker.`;
}

export function formatQueueSummary(
  lang: AppLanguage,
  count: number,
  totalSizeLabel: string
): string {
  return lang === 'bn'
    ? `${count}টি ফাইল · মোট ${totalSizeLabel}`
    : `${count} ${count === 1 ? 'file' : 'files'} · ${totalSizeLabel}`;
}

export function formatBatchCompletedCount(
  lang: AppLanguage,
  completed: number,
  total: number
): string {
  return lang === 'bn'
    ? `${completed} / ${total}টি সম্পন্ন`
    : `${completed} / ${total} uploaded`;
}

export function formatQueueOverflowWarning(
  lang: AppLanguage,
  overflowCount: number,
  maxFiles: number
): string {
  return lang === 'bn'
    ? `একসাথে সর্বোচ্চ ${maxFiles}টি ফাইল আপলোড করা যায় — অতিরিক্ত ${overflowCount}টি ফাইল যোগ করা হয়নি।`
    : `Maximum ${maxFiles} files can be uploaded per batch — ${overflowCount} extra ${
        overflowCount === 1 ? 'file was' : 'files were'
      } skipped.`;
}

export function formatTransferSpeed(bytesPerSec: number, lang: AppLanguage): string {
  const safe = Math.max(0, Number.isFinite(bytesPerSec) ? bytesPerSec : 0);
  if (safe < 1024) {
    const val = Math.round(safe);
    return lang === 'bn' ? `${val} B/সে` : `${val} B/s`;
  }
  if (safe < 1024 * 1024) {
    const kb = safe / 1024;
    const formatted = kb >= 100 ? String(Math.round(kb)) : kb.toFixed(1);
    return lang === 'bn' ? `${formatted} KB/সে` : `${formatted} KB/s`;
  }
  const mb = safe / (1024 * 1024);
  return lang === 'bn' ? `${mb.toFixed(1)} MB/সে` : `${mb.toFixed(1)} MB/s`;
}

export function formatDurationToken(seconds: number, lang: AppLanguage): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  if (safe < 1) {
    return lang === 'bn' ? '~1সে' : '~1s';
  }
  if (safe < 60) {
    return lang === 'bn' ? `~${safe}সে` : `~${safe}s`;
  }
  if (safe < 3600) {
    const mins = Math.floor(safe / 60);
    const remSecs = safe % 60;
    if (remSecs === 0) {
      return lang === 'bn' ? `~${mins}মি` : `~${mins}m`;
    }
    return lang === 'bn' ? `~${mins}মি ${remSecs}সে` : `~${mins}m ${remSecs}s`;
  }
  const hrs = Math.floor(safe / 3600);
  const remMins = Math.floor((safe % 3600) / 60);
  if (remMins === 0) {
    return lang === 'bn' ? `~${hrs}ঘ` : `~${hrs}h`;
  }
  return lang === 'bn' ? `~${hrs}ঘ ${remMins}মি` : `~${hrs}h ${remMins}m`;
}

export function formatUploadEta(seconds: number, lang: AppLanguage): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  if (safe < 1) {
    return lang === 'bn' ? 'প্রায় শেষ' : 'Almost done';
  }
  const token = formatDurationToken(safe, lang);
  return lang === 'bn' ? `${token} বাকি` : `${token} left`;
}

export function formatPreUploadTotalEta(seconds: number, lang: AppLanguage): string {
  const token = formatDurationToken(Math.max(1, seconds), lang);
  return lang === 'bn' ? `মোট সময়: ${token}` : `Total: ${token}`;
}

export function formatActiveBatchTotalEta(seconds: number, lang: AppLanguage): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  if (safe < 1) {
    return lang === 'bn' ? 'মোট বাকি: প্রায় শেষ' : 'Total: Almost done';
  }
  const token = formatDurationToken(safe, lang);
  return lang === 'bn' ? `মোট বাকি: ${token}` : `Total: ${token} left`;
}

export function formatDuplicateWarningSummary(
  lang: AppLanguage,
  count: number,
  sampleNames: string
): string {
  if (lang === 'bn') {
    return count === 1
      ? `সতর্কতা: "${sampleNames}" নামের ফাইলটি আগেই আপলোড করা হয়েছে। পুনরায় আপলোড করতে চাইলে "তবুও আপলোড করুন" ক্লিক করুন, নতুবা বাদ দিন।`
      : `সতর্কতা: বাছাই করা ${count}টি ফাইল আগেই আপলোড করা হয়েছে (${sampleNames})। পুনরায় আপলোড করতে চাইলে "তবুও আপলোড করুন" ক্লিক করুন, নতুবা বাদ দিন।`;
  }
  return count === 1
    ? `Already uploaded: "${sampleNames}" already exists in your cloud. Skip it or choose Upload Anyway to re-upload.`
    : `Already uploaded: ${count} selected files already exist in your cloud (${sampleNames}). Skip duplicates or choose Upload Anyway to re-upload.`;
}

export function formatFriendlyFileFormatLabel(
  mimeType: string | undefined,
  filename: string,
  lang: AppLanguage
): string {
  const { extLabel, formatKey } = resolveFriendlyFileType(mimeType, filename);
  if (lang === 'bn') {
    switch (formatKey) {
      case 'word':
        return 'Microsoft Word ডকুমেন্ট';
      case 'excel':
        return 'Microsoft Excel স্প্রেডশিট';
      case 'powerpoint':
        return 'PowerPoint প্রেজেন্টেশন';
      case 'odt':
        return 'OpenDocument টেক্সট';
      case 'ods':
        return 'OpenDocument স্প্রেডশিট';
      case 'odp':
        return 'OpenDocument প্রেজেন্টেশন';
      case 'rtf':
        return 'রিচ টেক্সট ডকুমেন্ট (RTF)';
      case 'epub':
        return 'EPUB ই-বুক';
      case 'zip':
        return 'ZIP আর্কাইভ';
      case 'rar':
        return 'RAR আর্কাইভ';
      case '7z':
        return '7-Zip আর্কাইভ';
      case 'archive':
        return `${extLabel} কম্প্রেসড আর্কাইভ`;
      case 'apk':
        return 'অ্যান্ড্রয়েড অ্যাপ প্যাকেজ (APK)';
      case 'executable':
        return `${extLabel} ইনস্টলার / প্যাকেজ`;
      case 'disk_image':
        return `${extLabel} ডিস্ক ইমেজ`;
      case 'pdf':
        return 'PDF ডকুমেন্ট';
      case 'csv':
        return extLabel === 'TSV' ? 'TSV টেবিল ডাটা' : 'CSV স্প্রেডশিট';
      case 'json':
        return 'JSON ডাটা';
      case 'text':
        return `${extLabel} টেক্সট / কোড`;
      case 'video':
        return `${extLabel} ভিডিও`;
      case 'audio':
        return `${extLabel} অডিও`;
      case 'image':
        return `${extLabel} ছবি`;
      default:
        return `${extLabel} ফাইল`;
    }
  }

  switch (formatKey) {
    case 'word':
      return 'Microsoft Word Document';
    case 'excel':
      return 'Microsoft Excel Spreadsheet';
    case 'powerpoint':
      return 'PowerPoint Presentation';
    case 'odt':
      return 'OpenDocument Text';
    case 'ods':
      return 'OpenDocument Spreadsheet';
    case 'odp':
      return 'OpenDocument Presentation';
    case 'rtf':
      return 'Rich Text Document (RTF)';
    case 'epub':
      return 'EPUB E-Book';
    case 'zip':
      return 'ZIP Archive';
    case 'rar':
      return 'RAR Archive';
    case '7z':
      return '7-Zip Archive';
    case 'archive':
      return `${extLabel} Compressed Archive`;
    case 'apk':
      return 'Android App Package (APK)';
    case 'executable':
      return `${extLabel} Executable / Package`;
    case 'disk_image':
      return `${extLabel} Disk Image`;
    case 'pdf':
      return 'PDF Document';
    case 'csv':
      return extLabel === 'TSV' ? 'TSV Data Table' : 'CSV Spreadsheet';
    case 'json':
      return 'JSON Data';
    case 'text':
      return `${extLabel} Text / Code`;
    case 'video':
      return `${extLabel} Video`;
    case 'audio':
      return `${extLabel} Audio`;
    case 'image':
      return `${extLabel} Image`;
    default:
      return `${extLabel} File`;
  }
}

export function formatSpreadsheetStats(
  rows: number,
  cols: number,
  truncated: boolean,
  lang: AppLanguage
): string {
  if (lang === 'bn') {
    return truncated
      ? `প্রথম ${rows} সারি · ${cols} কলাম`
      : `${rows} সারি · ${cols} কলাম`;
  }
  return truncated
    ? `First ${rows} rows · ${cols} cols`
    : `${rows} rows · ${cols} cols`;
}

export function formatArchiveItemCount(
  shown: number,
  total: number,
  truncated: boolean,
  lang: AppLanguage
): string {
  if (lang === 'bn') {
    return truncated ? `${total}টির মধ্যে ${shown}টি` : `${total}টি আইটেম`;
  }
  return truncated ? `${shown} of ${total} items` : `${total} items`;
}
