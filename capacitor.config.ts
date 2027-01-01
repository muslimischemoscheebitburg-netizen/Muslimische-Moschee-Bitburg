const config = {
  appId: 'de.bitburgermoschee.app',
  appName: 'Bitburger Moschee',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#071B15',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_launcher',
      iconColor: '#0D5C46',
      sound: 'adhan.mp3',
    },
  },
};

export default config;
