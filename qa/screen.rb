require 'xcodeproj'
project=Xcodeproj::Project.open('Kotoriwa.xcodeproj')
app=project.targets.find{|t| t.name=='Kotoriwa'}
ui=project.new_target(:ui_test_bundle,'ScreenTests',:ios,'16.0')
ui.add_dependency(app)
group=project.main_group.new_group('ScreenProbes')
ui.source_build_phase.add_file_reference(group.new_file('ScreenTests.swift'))
ui.build_configurations.each do |config|
  config.build_settings.merge!({'TEST_TARGET_NAME'=>'Kotoriwa','PRODUCT_BUNDLE_IDENTIFIER'=>'app.kotoriwa.qa.screens','GENERATE_INFOPLIST_FILE'=>'YES','SWIFT_VERSION'=>'5.0','TARGETED_DEVICE_FAMILY'=>'1','SUPPORTED_PLATFORMS'=>'iphoneos iphonesimulator','LD_RUNPATH_SEARCH_PATHS'=>'$(inherited) @executable_path/Frameworks @loader_path/Frameworks'})
end
project.save
scheme=Xcodeproj::XCScheme.new
scheme.configure_with_targets(app,ui,launch_target:true)
scheme.save_as(project.path,'ScreenQA',true)
