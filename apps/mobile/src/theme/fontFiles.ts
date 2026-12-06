/* eslint-disable @typescript-eslint/no-require-imports */
// Metro needs static require() calls for bundled assets. All three families are SIL OFL 1.1
// (licences beside the files in assets/fonts).
export const fontFiles = {
  'HindSiliguri-Regular': require('../../assets/fonts/HindSiliguri-Regular.ttf'),
  'HindSiliguri-Medium': require('../../assets/fonts/HindSiliguri-Medium.ttf'),
  'HindSiliguri-SemiBold': require('../../assets/fonts/HindSiliguri-SemiBold.ttf'),
  'HindSiliguri-Bold': require('../../assets/fonts/HindSiliguri-Bold.ttf'),
  'BalooDa2-SemiBold': require('../../assets/fonts/BalooDa2-SemiBold.ttf'),
  'BalooDa2-Bold': require('../../assets/fonts/BalooDa2-Bold.ttf'),
  'JetBrainsMono-SemiBold': require('../../assets/fonts/JetBrainsMono-SemiBold.ttf'),
  'JetBrainsMono-Bold': require('../../assets/fonts/JetBrainsMono-Bold.ttf'),
};
