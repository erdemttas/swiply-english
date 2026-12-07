import type { ImageSourcePropType } from 'react-native';

export const defaultProfileAvatar = require('../assets/brand/mascot-avatar.png') as ImageSourcePropType;

export const profileAvatars: readonly { key: string; label: string; source: ImageSourcePropType }[] = [
  { key: 'meerkat-explorer', label: 'Kaşif mirket', source: require('../assets/brand/avatar-01-meerkat-explorer.png') },
  { key: 'red-panda-autumn', label: 'Sonbahar pandası', source: require('../assets/brand/avatar-02-red-panda-autumn.png') },
  { key: 'otter-river', label: 'Nehir su samuru', source: require('../assets/brand/avatar-03-otter-river.png') },
  { key: 'fox-snow', label: 'Karlı tilki', source: require('../assets/brand/avatar-04-fox-snow.png') },
  { key: 'capybara-garden', label: 'Bahçıvan kapibara', source: require('../assets/brand/avatar-05-capybara-garden.png') },
  { key: 'penguin-aurora', label: 'Kutup pengueni', source: require('../assets/brand/avatar-06-penguin-aurora.png') },
  { key: 'koala-eucalyptus', label: 'Okaliptüs koalası', source: require('../assets/brand/avatar-07-koala-eucalyptus.png') },
  { key: 'cat-study', label: 'Çalışkan kedi', source: require('../assets/brand/avatar-08-cat-study.png') },
  { key: 'elephant-savanna', label: 'Savanna fili', source: require('../assets/brand/avatar-09-elephant-savanna.png') },
  { key: 'golden-retriever-country', label: 'Kır köpeği', source: require('../assets/brand/avatar-10-golden-retriever-country.png') },
];
