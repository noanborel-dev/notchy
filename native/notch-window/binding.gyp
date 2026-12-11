{
  "targets": [
    {
      "target_name": "notch_window",
      "sources": ["notch_window.mm"],
      "xcode_settings": { "OTHER_CPLUSPLUSFLAGS": ["-fobjc-arc"], "MACOSX_DEPLOYMENT_TARGET": "11.0" },
      "link_settings": { "libraries": ["-framework AppKit"] }
    }
  ]
}
