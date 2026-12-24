Pod::Spec.new do |s|
  s.name           = 'DenHome'
  s.version        = '1.1.0'
  s.summary        = 'Apple Home, Hue Bridge, battery, iCloud and widget data for Den'
  s.description    = 'Reads and switches Apple Home lights and outlets, saves off timers in Apple Home, and shares the layout and the widget data.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'HomeKit', 'Security', 'WidgetKit', 'UserNotifications'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift}"
end
