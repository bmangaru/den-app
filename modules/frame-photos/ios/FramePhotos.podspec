Pod::Spec.new do |s|
  s.name           = 'FramePhotos'
  s.version        = '1.0.0'
  s.summary        = 'Photos, crops, the Frame look, tracking and iCloud for Frame'
  s.description    = 'Lists and shows your photos, saves crops and proof copies with Core Image, follows the car and boat through a shoot with Vision, and keeps Frame folders in iCloud Drive.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Photos', 'PhotosUI', 'CoreImage', 'Vision', 'ImageIO', 'UniformTypeIdentifiers', 'BackgroundTasks'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift}"
end
