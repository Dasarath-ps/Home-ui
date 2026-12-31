const fs = require('fs');
const path = require('path');
const {
  AndroidConfig,
  createRunOncePlugin,
  withAndroidManifest,
  withAndroidStyles,
  withDangerousMod,
  withGradleProperties,
  withStringsXml,
} = require('expo/config-plugins');

const pkg = require('../package.json');

const { assignStylesValue, getAppThemeGroup } = AndroidConfig.Styles;

const LAUNCHER_PERMISSIONS = [
  'android.permission.QUERY_ALL_PACKAGES',
  'android.permission.ACCESS_HIDDEN_PROFILES',
  'android.permission.READ_CALENDAR',
  'android.permission.ACCESS_COARSE_LOCATION',
];

const NOTIFICATION_LISTENER_SERVICE =
  'expo.modules.launchercore.LauncherNotificationListener';
const ACCESSIBILITY_LOCK_SERVICE =
  'expo.modules.launchercore.LauncherLockAccessibilityService';

function ensurePermissions(manifest) {
  if (!manifest['uses-permission']) {
    manifest['uses-permission'] = [];
  }

  for (const permission of LAUNCHER_PERMISSIONS) {
    const exists = manifest['uses-permission'].some(
      (item) => item?.$?.['android:name'] === permission
    );
    if (!exists) {
      manifest['uses-permission'].push({
        $: { 'android:name': permission },
      });
    }
  }
}

function hasIntentQuery(queriesNode, actionName, categoryName) {
  const intents = queriesNode.intent ?? [];
  return intents.some((intent) => {
    const actions = intent.action ?? [];
    const hasAction = actions.some((a) => a?.$?.['android:name'] === actionName);
    if (!hasAction) return false;
    if (!categoryName) return true;
    const categories = intent.category ?? [];
    return categories.some((c) => c?.$?.['android:name'] === categoryName);
  });
}

function ensureQueries(manifest) {
  if (!manifest.queries) {
    manifest.queries = [{}];
  } else if (manifest.queries.length === 0) {
    manifest.queries.push({});
  }

  const queriesNode = manifest.queries[0];
  if (!queriesNode.intent) {
    queriesNode.intent = [];
  }

  if (
    !hasIntentQuery(
      queriesNode,
      'android.intent.action.MAIN',
      'android.intent.category.LAUNCHER'
    )
  ) {
    queriesNode.intent.push({
      action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
      category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
    });
  }

  const themeActions = [
    'org.adw.launcher.THEMES',
    'com.novalauncher.THEME',
    'android.intent.action.SHOW_ALARMS',
  ];
  for (const action of themeActions) {
    if (!hasIntentQuery(queriesNode, action)) {
      queriesNode.intent.push({
        action: [{ $: { 'android:name': action } }],
      });
    }
  }

  if (
    !hasIntentQuery(
      queriesNode,
      'android.intent.action.MAIN',
      'android.intent.category.APP_CALENDAR'
    )
  ) {
    queriesNode.intent.push({
      action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
      category: [{ $: { 'android:name': 'android.intent.category.APP_CALENDAR' } }],
    });
  }
}

function hasHomeIntentFilter(activity) {
  const filters = activity['intent-filter'] ?? [];
  return filters.some((filter) => {
    const actions = filter.action ?? [];
    const categories = filter.category ?? [];
    const hasMain = actions.some(
      (a) => a?.$?.['android:name'] === 'android.intent.action.MAIN'
    );
    const hasHome = categories.some(
      (c) => c?.$?.['android:name'] === 'android.intent.category.HOME'
    );
    const hasDefault = categories.some(
      (c) => c?.$?.['android:name'] === 'android.intent.category.DEFAULT'
    );
    return hasMain && hasHome && hasDefault;
  });
}

function configureMainActivity(androidManifest) {
  const mainApplication =
    AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
  const activities = mainApplication.activity ?? [];
  const mainActivity =
    activities.find(
      (activity) =>
        activity?.$?.['android:name'] === '.MainActivity' ||
        activity?.$?.['android:name']?.endsWith('.MainActivity')
    ) ?? AndroidConfig.Manifest.getMainActivityOrThrow(androidManifest);

  mainActivity.$['android:launchMode'] = 'singleTask';
  mainActivity.$['android:stateNotNeeded'] = 'true';
  mainActivity.$['android:exported'] = 'true';
  mainActivity.$['android:theme'] = '@style/AppTheme';

  if (!mainActivity['intent-filter']) {
    mainActivity['intent-filter'] = [];
  }

  if (!hasHomeIntentFilter(mainActivity)) {
    mainActivity['intent-filter'].push({
      action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
      category: [
        { $: { 'android:name': 'android.intent.category.HOME' } },
        { $: { 'android:name': 'android.intent.category.DEFAULT' } },
      ],
    });
  }
}

function upsertService(mainApplication, serviceConfig) {
  if (!mainApplication.service) {
    mainApplication.service = [];
  }

  const serviceName = serviceConfig.$['android:name'];
  const existingIndex = mainApplication.service.findIndex(
    (service) => service?.$?.['android:name'] === serviceName
  );

  if (existingIndex >= 0) {
    mainApplication.service[existingIndex] = serviceConfig;
  } else {
    mainApplication.service.push(serviceConfig);
  }
}

function configureLauncherServices(androidManifest) {
  const mainApplication =
    AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);

  upsertService(mainApplication, {
    $: {
      'android:name': NOTIFICATION_LISTENER_SERVICE,
      'android:label': 'Home Notifications',
      'android:permission': 'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE',
      'android:exported': 'true',
    },
    'intent-filter': [
      {
        action: [
          {
            $: {
              'android:name':
                'android.service.notification.NotificationListenerService',
            },
          },
        ],
      },
    ],
  });

  upsertService(mainApplication, {
    $: {
      'android:name': ACCESSIBILITY_LOCK_SERVICE,
      'android:label': 'Home Double-Tap to Sleep',
      'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
      'android:exported': 'true',
    },
    'intent-filter': [
      {
        action: [
          {
            $: {
              'android:name': 'android.accessibilityservice.AccessibilityService',
            },
          },
        ],
      },
    ],
    'meta-data': [
      {
        $: {
          'android:name': 'android.accessibilityservice',
          'android:resource': '@xml/accessibility_service_config',
        },
      },
    ],
  });
}

const TRANSPARENT_STYLE_ITEMS = [
  { name: 'android:windowShowWallpaper', value: 'true' },
  { name: 'android:windowBackground', value: '@android:color/transparent' },
  { name: 'android:colorBackgroundCacheHint', value: '@null' },
  { name: 'android:statusBarColor', value: '@android:color/transparent' },
  { name: 'android:navigationBarColor', value: '@android:color/transparent' },
  { name: 'android:windowTranslucentStatus', value: 'false' },
  { name: 'android:windowTranslucentNavigation', value: 'false' },
  { name: 'android:windowDrawsSystemBarBackgrounds', value: 'true' },
];

function withLauncherManifest(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    ensurePermissions(manifest);
    ensureQueries(manifest);
    configureMainActivity(config.modResults);
    configureLauncherServices(config.modResults);
    return config;
  });
}

function withLauncherStyles(config) {
  return withAndroidStyles(config, (config) => {
    let styles = config.modResults;
    const appThemeGroup = getAppThemeGroup();

    for (const item of TRANSPARENT_STYLE_ITEMS) {
      styles = assignStylesValue(styles, {
        add: true,
        parent: appThemeGroup,
        name: item.name,
        value: item.value,
      });
    }

    const existingStyles = styles.resources?.style ?? [];
    const hasSplashTheme = existingStyles.some(
      (s) => s?.$?.name === 'Theme.App.SplashScreen'
    );
    if (hasSplashTheme) {
      const splashGroup = { name: 'Theme.App.SplashScreen' };
      for (const item of TRANSPARENT_STYLE_ITEMS) {
        styles = assignStylesValue(styles, {
          add: true,
          parent: splashGroup,
          name: item.name,
          value: item.value,
        });
      }
    }

    config.modResults = styles;
    return config;
  });
}

function withLauncherStrings(config) {
  return withStringsXml(config, (config) => {
    config.modResults = AndroidConfig.Strings.setStringItem(
      [
        {
          $: {
            name: 'accessibility_service_description',
            translatable: 'false',
          },
          _: 'Allows double-tapping empty space on the home screen to lock your device while preserving fingerprint and biometric unlock. Collects no data.',
        },
      ],
      config.modResults
    );
    return config;
  });
}

function withAccessibilityServiceXml(config) {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const xmlDir = path.join(
        config.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'xml'
      );
      await fs.promises.mkdir(xmlDir, { recursive: true });

      const xmlContent = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault"
    android:canPerformGestures="false"
    android:canRetrieveWindowContent="false"
    android:description="@string/accessibility_service_description"
    android:notificationTimeout="100" />
`;

      await fs.promises.writeFile(
        path.join(xmlDir, 'accessibility_service_config.xml'),
        xmlContent,
        'utf8'
      );
      return config;
    },
  ]);
}

function withReleaseMinify(config) {
  return withGradleProperties(config, (config) => {
    const props = config.modResults;
    const key = 'android.enableMinifyInReleaseBuilds';
    const existing = props.find((p) => p.type === 'property' && p.key === key);
    if (existing) {
      existing.value = 'true';
    } else {
      props.push({ type: 'property', key, value: 'true' });
    }
    return config;
  });
}

const withLauncherConfig = (config) => {
  config = withLauncherManifest(config);
  config = withLauncherStyles(config);
  config = withLauncherStrings(config);
  config = withAccessibilityServiceXml(config);
  config = withReleaseMinify(config);
  return config;
};

module.exports = createRunOncePlugin(
  withLauncherConfig,
  'with-launcher-config',
  pkg.version
);
