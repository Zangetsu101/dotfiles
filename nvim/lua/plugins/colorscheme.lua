vim.o.termguicolors = true

return {
  'folke/tokyonight.nvim',
  lazy = false,
  priority = 1000,
  opts = {
    style = 'night',
    transparent = true,
    styles = {
      sidebars = 'transparent',
      floats = 'transparent',
    },
    on_highlights = function(hl, c)
      -- Show inline code with a color only, without a background.
      hl['@markup.raw.markdown_inline'] = { fg = c.blue }
    end,
  },
  config = function(_, opts)
    require('tokyonight').setup(opts)
    vim.cmd.colorscheme('tokyonight-night')
  end,
}
