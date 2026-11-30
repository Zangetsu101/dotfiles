return {
  'sphamba/smear-cursor.nvim',
  opts = {
    -- Noice draws the command line in a floating window. Smear Cursor
    -- expects the native command line at the bottom of the screen, so it
    -- moves and hides the cursor at the wrong position and causes flicker.
    smear_to_cmd = false,
  },
}
