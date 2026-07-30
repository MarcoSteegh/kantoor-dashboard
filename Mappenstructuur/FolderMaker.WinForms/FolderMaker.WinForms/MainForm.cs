using Svg;

namespace FolderMaker.WinForms;

public partial class MainForm : Form
{
    private static readonly Color StatusColorDefault = Color.FromArgb(70, 70, 70);
    private static readonly Color StatusColorInfo = Color.FromArgb(45, 82, 138);
    private static readonly Color StatusColorWarning = Color.FromArgb(170, 120, 20);
    private static readonly Color StatusColorSuccess = Color.FromArgb(56, 142, 60);
    private static readonly Color StatusColorCanceled = Color.FromArgb(150, 80, 20);

    private readonly ITemplateProvider _templateProvider;
    private readonly TemplateService? _templateService;
    private readonly FolderGenerationService _folderGenerationService;
    private string? _rootPath;
    private readonly ProgressBar _generationProgressBar = new();
    private readonly Label _generationStatusLabel = new();
    private readonly Button _btnCancelGeneration = new();
    private CancellationTokenSource? _generationCts;
    private bool _hasShownFolderNameNormalizationInfo;
    private Image? _headerLogoImage;

    public MainForm()
        : this(
            new TemplateService(TemplateStoragePaths.GetUserTemplatePath(), TemplateStoragePaths.GetDefaultTemplatePath()),
            new FolderGenerationService())
    {
    }

    internal MainForm(ITemplateProvider templateProvider, FolderGenerationService folderGenerationService)
    {
        InitializeComponent();
        KeyPreview = true;
        KeyDown += MainForm_KeyDown;
        Disposed += (_, _) => _headerLogoImage?.Dispose();
        InitializeProgressUi();
        _folderGenerationService = folderGenerationService;
        _templateProvider = templateProvider;
        _templateService = templateProvider as TemplateService;
        InitializeHeaderBranding();
        InitializeDefaults();
        InitializeCustomerTypeOptions();
        InitializeTemplateCustomization();
    }

    private void InitializeHeaderBranding()
    {
        pnlHeader.Resize += (_, _) => LayoutHeaderBranding();
        LoadHeaderLogo();
        LayoutHeaderBranding();
    }

    private void LoadHeaderLogo()
    {
        var logoPath = Path.Combine(AppContext.BaseDirectory, "FiscAccountLogo.svg");
        if (!File.Exists(logoPath))
        {
            pnlHeaderLogo.Visible = false;
            picHeaderLogo.Visible = false;
            return;
        }

        try
        {
            var svgDocument = SvgDocument.Open<SvgDocument>(logoPath);
            _headerLogoImage?.Dispose();
            _headerLogoImage = svgDocument.Draw(picHeaderLogo.Width, picHeaderLogo.Height);
            picHeaderLogo.Image = _headerLogoImage;
            pnlHeaderLogo.Visible = true;
            picHeaderLogo.Visible = true;
        }
        catch
        {
            picHeaderLogo.Image = null;
            picHeaderLogo.Visible = false;
            pnlHeaderLogo.Visible = false;
        }
    }

    private void LayoutHeaderBranding()
    {
        var headerHeight = pnlHeader.ClientSize.Height;
        var logoPanelTop = Math.Max(8, (headerHeight - pnlHeaderLogo.Height) / 2);
        pnlHeaderLogo.Location = new Point(20, logoPanelTop);

        btnAbout.Location = new Point(
            pnlHeader.ClientSize.Width - pnlHeader.Padding.Right - btnAbout.Width,
            Math.Max(14, (headerHeight - btnAbout.Height) / 2));

        var leftBoundary = pnlHeaderLogo.Visible && picHeaderLogo.Image is not null
            ? pnlHeaderLogo.Right + 18
            : 20;
        var rightBoundary = btnAbout.Left - 18;
        var availableWidth = Math.Max(120, rightBoundary - leftBoundary);
        var desiredWidth = Math.Min(420, availableWidth);
        var centeredLeft = (pnlHeader.ClientSize.Width - desiredWidth) / 2;
        var titleLeft = Math.Max(leftBoundary, Math.Min(centeredLeft, rightBoundary - desiredWidth));

        lblTitle.Location = new Point(titleLeft, Math.Max(16, (headerHeight - lblTitle.Height) / 2));
        lblTitle.Size = new Size(desiredWidth, lblTitle.Height);
    }

    private void InitializeTemplateCustomization()
    {
        var supportsTemplateCustomization = _templateService is not null &&
                                            !string.IsNullOrWhiteSpace(_templateService.UserTemplateFilePath);

        pnlTemplateActions.Resize += (_, _) => LayoutTemplateActionButtons();

        btnEditTemplate.Enabled = supportsTemplateCustomization;
        btnResetTemplate.Enabled = supportsTemplateCustomization;
        btnFormatTemplate.Enabled = supportsTemplateCustomization;
        btnExampleTemplate.Enabled = supportsTemplateCustomization;
        btnOpenBackups.Enabled = supportsTemplateCustomization;

        if (!supportsTemplateCustomization)
        {
            return;
        }

        var initializationMessage = _templateService!.EnsureUserTemplateInitialized();
        if (!string.IsNullOrWhiteSpace(initializationMessage))
        {
            ShowStatus(initializationMessage, StatusColorInfo);
        }

        LayoutTemplateActionButtons();
    }

    private void LayoutTemplateActionButtons()
    {
        const int buttonHeight = 28;
        const int gap = 8;
        const int topMargin = 3;

        var buttons = new[]
        {
            btnEditTemplate,
            btnResetTemplate,
            btnFormatTemplate,
            btnExampleTemplate,
            btnOpenBackups
        };

        var width = pnlTemplateActions.ClientSize.Width;
        if (width <= 0)
        {
            return;
        }

        var singleRowButtonWidth = (width - (gap * (buttons.Length - 1))) / buttons.Length;
        var canUseSingleRow = singleRowButtonWidth >= 88;

        if (canUseSingleRow)
        {
            for (var i = 0; i < buttons.Length; i++)
            {
                var button = buttons[i];
                var x = i * (singleRowButtonWidth + gap);

                button.Location = new Point(x, topMargin);
                button.Size = new Size(singleRowButtonWidth, buttonHeight);
            }

            tableLayoutPanel1.RowStyles[6].Height = 40F;
            return;
        }

        var topRowCount = 3;
        var bottomRowCount = buttons.Length - topRowCount;
        var topRowWidth = (width - (gap * (topRowCount - 1))) / topRowCount;
        var bottomRowWidth = (width - (gap * (bottomRowCount - 1))) / bottomRowCount;
        var secondRowY = topMargin + buttonHeight + 6;

        for (var i = 0; i < topRowCount; i++)
        {
            var x = i * (topRowWidth + gap);
            buttons[i].Location = new Point(x, topMargin);
            buttons[i].Size = new Size(topRowWidth, buttonHeight);
        }

        for (var i = 0; i < bottomRowCount; i++)
        {
            var x = i * (bottomRowWidth + gap);
            buttons[topRowCount + i].Location = new Point(x, secondRowY);
            buttons[topRowCount + i].Size = new Size(bottomRowWidth, buttonHeight);
        }

        tableLayoutPanel1.RowStyles[6].Height = 68F;
    }

    private void InitializeCustomerTypeOptions()
    {
        cmbKlantType.Items.Clear();
        cmbKlantType.Items.Add("Zakelijk");
        cmbKlantType.Items.Add("Particulier");
        cmbKlantType.SelectedIndex = 0;
    }

    private string GetSelectedProfileKey()
    {
        return cmbKlantType.SelectedIndex == 1
            ? TemplateService.PrivateProfile
            : TemplateService.BusinessProfile;
    }

    private void MainForm_KeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Escape)
        {
            return;
        }

        if (_generationCts is null || _generationCts.IsCancellationRequested)
        {
            return;
        }

        _generationCts.Cancel();
        e.Handled = true;
        e.SuppressKeyPress = true;
    }

    private void InitializeProgressUi()
    {
        _generationStatusLabel.AutoSize = true;
        _generationStatusLabel.ForeColor = StatusColorDefault;
        _generationStatusLabel.Text = string.Empty;
        _generationStatusLabel.Visible = false;

        _generationProgressBar.Style = ProgressBarStyle.Continuous;
        _generationProgressBar.Visible = false;

        _btnCancelGeneration.Text = "Annuleren";
        _btnCancelGeneration.Visible = false;
        _btnCancelGeneration.Enabled = false;
        _btnCancelGeneration.Size = new Size(100, 24);
        _btnCancelGeneration.Click += (_, _) => _generationCts?.Cancel();

        pnlOutput.Controls.Add(_generationStatusLabel);
        pnlOutput.Controls.Add(_generationProgressBar);
        pnlOutput.Controls.Add(_btnCancelGeneration);
        pnlOutput.Resize += (_, _) => LayoutOutputPanel();

        LayoutOutputPanel();
    }

    private void LayoutOutputPanel()
    {
        var left = 25;
        var rightPadding = 25;
        var width = Math.Max(120, pnlOutput.ClientSize.Width - left - rightPadding);

        lblOutputTitle.Location = new Point(left, 15);
        _generationStatusLabel.Location = new Point(160, 15);
        _btnCancelGeneration.Location = new Point(left + width - _btnCancelGeneration.Width, 11);
        _generationProgressBar.Location = new Point(left, 35);
        _generationProgressBar.Size = new Size(width, 14);

        lstOutput.Location = new Point(left, 55);
        lstOutput.Size = new Size(width, Math.Max(80, pnlOutput.ClientSize.Height - 80));
    }

    private void SetGenerationBusyState(bool busy, int totalItems = 0)
    {
        btnGenerate.Enabled = !busy;
        btnPickRoot.Enabled = !busy;
        btnEditTemplate.Enabled = !busy && _templateService is not null;
        btnResetTemplate.Enabled = !busy && _templateService is not null;
        btnFormatTemplate.Enabled = !busy && _templateService is not null;
        btnExampleTemplate.Enabled = !busy && _templateService is not null;
        btnOpenBackups.Enabled = !busy && _templateService is not null;
        txtKlantnaam.Enabled = !busy;
        txtKlantnummer.Enabled = !busy;
        numStartjaar.Enabled = !busy;
        numEindjaar.Enabled = !busy;
        UseWaitCursor = busy;

        _generationProgressBar.Visible = busy;
        _btnCancelGeneration.Visible = busy;
        _btnCancelGeneration.Enabled = busy;

        if (busy)
        {
            var max = Math.Max(1, totalItems);
            _generationProgressBar.Minimum = 0;
            _generationProgressBar.Maximum = max;
            _generationProgressBar.Value = 0;
            ShowStatus($"Bezig: 0/{totalItems} mappen", StatusColorDefault);
        }
        else
        {
            _generationProgressBar.Value = 0;
        }
    }

    private void ShowStatus(string message, Color color)
    {
        _generationStatusLabel.ForeColor = color;
        _generationStatusLabel.Text = message;
        _generationStatusLabel.Visible = true;
    }

    private void ClearStatus()
    {
        _generationStatusLabel.Text = string.Empty;
        _generationStatusLabel.Visible = false;
        _generationStatusLabel.ForeColor = StatusColorDefault;
    }

    private void InitializeDefaults()
    {
        var now = DateTime.Now.Year;
        numStartjaar.Value = Math.Clamp(now, (int)numStartjaar.Minimum, (int)numStartjaar.Maximum);
        numEindjaar.Value = Math.Clamp(now + 1, (int)numEindjaar.Minimum, (int)numEindjaar.Maximum);
    }

    private void btnPickRoot_Click(object sender, EventArgs e)
    {
        using var dialog = new FolderBrowserDialog
        {
            Description = "Kies de hoofdmap waar de klantmap moet komen",
            UseDescriptionForTitle = true,
            ShowNewFolderButton = true
        };

        if (dialog.ShowDialog(this) == DialogResult.OK)
        {
            _rootPath = dialog.SelectedPath;
            lblRootPath.Text = _rootPath;
        }
    }

    private void btnAbout_Click(object sender, EventArgs e)
    {
        var aboutText = string.Join(Environment.NewLine,
            "Mappenstructuur Fisc-Account",
            $"Versie: {Application.ProductVersion}",
            string.Empty,
            "Ontwikkeld door:",
            "mr. M.L.M.A. Steegh RB",
            string.Empty,
            "Copyright © 2026 mr. M.L.M.A. Steegh RB. Alle rechten voorbehouden.");

        MessageBox.Show(
            this,
            aboutText,
            "Over Mappenstructuur Fisc-Account",
            MessageBoxButtons.OK,
            MessageBoxIcon.Information);
    }

    private void btnEditTemplate_Click(object sender, EventArgs e)
    {
        OpenTemplateEditor();
    }

    private void OpenTemplateEditor()
    {
        if (_templateService is null || string.IsNullOrWhiteSpace(_templateService.UserTemplateFilePath))
        {
            return;
        }

        var initializationMessage = _templateService.EnsureUserTemplateInitialized();
        if (!string.IsNullOrWhiteSpace(initializationMessage))
        {
            ShowStatus(initializationMessage, StatusColorInfo);
        }

        try
        {
            var editorInfo = new System.Diagnostics.ProcessStartInfo
            {
                FileName = "notepad.exe",
                Arguments = $"\"{_templateService.UserTemplateFilePath}\"",
                UseShellExecute = true
            };

            System.Diagnostics.Process.Start(editorInfo);
            ShowStatus($"Template geopend: {_templateService.UserTemplateFilePath}", StatusColorInfo);
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, ex.Message, "Template openen mislukt", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private bool EnsureUserTemplateJsonIsValid()
    {
        if (_templateService is null)
        {
            return true;
        }

        if (_templateService.TryValidateUserTemplateJson(out var validationError))
        {
            return true;
        }

        var pathText = _templateService.UserTemplateFilePath ?? "onbekend pad";
        var choice = MessageBox.Show(
            this,
            $"Persoonlijke template bevat ongeldige JSON en kan nu niet gebruikt worden.\n\n{validationError}\n\nBestand:\n{pathText}\n\nWil je de template nu openen om dit te herstellen?",
            "Template JSON fout",
            MessageBoxButtons.YesNo,
            MessageBoxIcon.Error);

        if (choice == DialogResult.Yes)
        {
            OpenTemplateEditor();
        }

        ShowStatus("Generatie gestopt: corrigeer eerst de template JSON.", StatusColorWarning);
        return false;
    }

    private void btnResetTemplate_Click(object sender, EventArgs e)
    {
        if (_templateService is null)
        {
            return;
        }

        var confirm = MessageBox.Show(
            this,
            "Persoonlijke template terugzetten naar standaard?\nBestaande aanpassingen gaan verloren.",
            "Template resetten",
            MessageBoxButtons.YesNo,
            MessageBoxIcon.Question);

        if (confirm != DialogResult.Yes)
        {
            return;
        }

        if (!TryBackupTemplateBeforeOverwrite())
        {
            return;
        }

        var resultMessage = _templateService.ResetUserTemplateToDefault();
        if (!string.IsNullOrWhiteSpace(resultMessage))
        {
            ShowStatus(resultMessage, StatusColorInfo);
        }
    }

    private void btnFormatTemplate_Click(object sender, EventArgs e)
    {
        if (_templateService is null)
        {
            return;
        }

        var success = _templateService.TryFormatUserTemplateJson(out var message);
        ShowStatus(message, success ? StatusColorInfo : StatusColorWarning);

        if (success)
        {
            var choice = MessageBox.Show(
                this,
                "Template is geformatteerd. Wil je het bestand nu openen?",
                "Template geformatteerd",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Information);

            if (choice == DialogResult.Yes)
            {
                OpenTemplateEditor();
            }
        }
    }

    private void btnExampleTemplate_Click(object sender, EventArgs e)
    {
        if (_templateService is null)
        {
            return;
        }

        var fileExists = !string.IsNullOrWhiteSpace(_templateService.UserTemplateFilePath) &&
                         File.Exists(_templateService.UserTemplateFilePath) &&
                         new FileInfo(_templateService.UserTemplateFilePath).Length > 0;

        var overwrite = true;
        if (fileExists)
        {
            var confirm = MessageBox.Show(
                this,
                "Er bestaat al een persoonlijke template. Overschrijven met een compact voorbeeld?",
                "Voorbeeldtemplate",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question);

            if (confirm != DialogResult.Yes)
            {
                return;
            }

            if (!TryBackupTemplateBeforeOverwrite())
            {
                return;
            }
        }

        var success = _templateService.TryWriteSampleUserTemplate(out var message, overwrite);
        ShowStatus(message, success ? StatusColorInfo : StatusColorWarning);

        if (success)
        {
            var choice = MessageBox.Show(
                this,
                "Voorbeeldtemplate is opgeslagen. Wil je het bestand nu openen?",
                "Voorbeeldtemplate",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Information);

            if (choice == DialogResult.Yes)
            {
                OpenTemplateEditor();
            }
        }
    }

    private void btnOpenBackups_Click(object sender, EventArgs e)
    {
        if (_templateService is null || string.IsNullOrWhiteSpace(_templateService.UserTemplateFilePath))
        {
            return;
        }

        try
        {
            var directory = Path.GetDirectoryName(_templateService.UserTemplateFilePath);
            if (string.IsNullOrWhiteSpace(directory))
            {
                ShowStatus("Backupmap kon niet bepaald worden.", StatusColorWarning);
                return;
            }

            Directory.CreateDirectory(directory);

            var explorerInfo = new System.Diagnostics.ProcessStartInfo
            {
                FileName = "explorer.exe",
                Arguments = $"\"{directory}\"",
                UseShellExecute = true
            };

            System.Diagnostics.Process.Start(explorerInfo);
            ShowStatus($"Backupmap geopend: {directory}", StatusColorInfo);
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, ex.Message, "Backupmap openen mislukt", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private bool TryBackupTemplateBeforeOverwrite()
    {
        if (_templateService is null)
        {
            return true;
        }

        var success = _templateService.TryCreateUserTemplateBackup(out var backupMessage, out _);
        if (success)
        {
            ShowStatus(backupMessage, StatusColorInfo);
            return true;
        }

        if (backupMessage.Contains("Geen persoonlijke template", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        var continueWithoutBackup = MessageBox.Show(
            this,
            $"{backupMessage}\n\nDoorgaan zonder backup?",
            "Backup mislukt",
            MessageBoxButtons.YesNo,
            MessageBoxIcon.Warning);

        return continueWithoutBackup == DialogResult.Yes;
    }

    private async void btnGenerate_Click(object sender, EventArgs e)
    {
        lstOutput.Items.Clear();
        ClearStatus();

        var klantnaam = txtKlantnaam.Text.Trim();
        var klantnummer = txtKlantnummer.Text.Trim();
        var start = (int)numStartjaar.Value;
        var einde = (int)numEindjaar.Value;

        var validationResult = _folderGenerationService.ValidateInput(klantnaam, start, einde);
        if (!validationResult.IsValid)
        {
            ShowStatus(validationResult.Message ?? "Ongeldige invoer.", StatusColorWarning);
            return;
        }

        if (string.IsNullOrWhiteSpace(_rootPath))
        {
            ShowStatus("Kies eerst een doelmap (root).", StatusColorWarning);
            return;
        }

        if (!EnsureUserTemplateJsonIsValid())
        {
            return;
        }

        try
        {
            var profileKey = GetSelectedProfileKey();
            var templateResult = _templateProvider.GetTemplate(profileKey);
            if (!string.IsNullOrWhiteSpace(templateResult.WarningMessage))
            {
                ShowStatus(templateResult.WarningMessage, StatusColorWarning);
            }

            var plan = _folderGenerationService.PrepareGeneration(_rootPath!, klantnaam, klantnummer, start, einde, templateResult.Paths);
            if (!_hasShownFolderNameNormalizationInfo &&
                !string.Equals(plan.RequestedFolderName, plan.SafeFolderName, StringComparison.Ordinal))
            {
                ShowStatus(
                    $"Mapnaam aangepast voor Windows-bestandssysteem. Gewenst: {plan.RequestedFolderName} | Gebruikt: {plan.SafeFolderName}",
                    StatusColorInfo);
                _hasShownFolderNameNormalizationInfo = true;
            }

            var basePath = plan.BasePath;

            if (Directory.Exists(basePath))
            {
                var confirm = MessageBox.Show(
                    this,
                    $"De map bestaat al:\n{basePath}\n\nWil je doorgaan en ontbrekende mappen toevoegen?",
                    "Map bestaat al",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Question);

                if (confirm != DialogResult.Yes)
                {
                    ShowStatus("Generatie geannuleerd door gebruiker.", StatusColorWarning);
                    return;
                }
            }

            Directory.CreateDirectory(basePath);

            if (plan.InvalidTemplatePaths.Count > 0)
            {
                var preview = string.Join(Environment.NewLine, plan.InvalidTemplatePaths.Distinct().Take(5));
                MessageBox.Show(
                    this,
                    "Onveilige of ongeldige paden gevonden in template. Voorbeeld(en):\n" + preview,
                    "Template fout",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return;
            }

            _generationCts = new CancellationTokenSource();
            SetGenerationBusyState(true, plan.OrderedPaths.Count);

            var progress = new Progress<int>(createdCount =>
            {
                _generationProgressBar.Value = Math.Min(createdCount, _generationProgressBar.Maximum);
                ShowStatus($"Bezig: {createdCount}/{plan.OrderedPaths.Count} mappen", StatusColorDefault);
            });

            var created = await Task.Run(
                () => _folderGenerationService.CreateDirectories(plan.OrderedPaths, progress, _generationCts.Token),
                _generationCts.Token);

            foreach (var path in created)
            {
                lstOutput.Items.Add(path);
            }

            ShowStatus($"Gereed: {created.Count} mappen aangemaakt", StatusColorSuccess);
        }
        catch (OperationCanceledException)
        {
            ShowStatus("Generatie geannuleerd.", StatusColorCanceled);
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, ex.Message, "Fout bij aanmaken", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        finally
        {
            _generationCts?.Dispose();
            _generationCts = null;
            SetGenerationBusyState(false);
        }
    }

}
