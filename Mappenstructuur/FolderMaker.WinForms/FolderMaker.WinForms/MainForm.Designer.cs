namespace FolderMaker.WinForms
{
    partial class MainForm
    {
        private System.ComponentModel.IContainer components = null;

        protected override void Dispose(bool disposing)
        {
            if (disposing && (components != null))
            {
                components.Dispose();
            }
            base.Dispose(disposing);
        }

        #region Windows Form Designer generated code

        private void InitializeComponent()
        {
            this.pnlHeader = new Panel();
            this.pnlHeaderDivider = new Panel();
            this.pnlHeaderLogo = new Panel();
            this.picHeaderLogo = new PictureBox();
            this.lblTitle = new Label();
            this.btnAbout = new Button();
            this.pnlForm = new Panel();
            this.tableLayoutPanel1 = new TableLayoutPanel();
            this.lblKlantnaam = new Label();
            this.txtKlantnaam = new TextBox();
            this.lblKlantnummer = new Label();
            this.txtKlantnummer = new TextBox();
            this.lblKlantType = new Label();
            this.cmbKlantType = new ComboBox();
            this.lblStartjaar = new Label();
            this.numStartjaar = new NumericUpDown();
            this.lblEindjaar = new Label();
            this.numEindjaar = new NumericUpDown();
            this.lblRoot = new Label();
            this.pnlRootPicker = new Panel();
            this.lblRootPath = new Label();
            this.btnPickRoot = new Button();
            this.lblTemplate = new Label();
            this.pnlTemplateActions = new Panel();
            this.btnEditTemplate = new Button();
            this.btnResetTemplate = new Button();
            this.btnFormatTemplate = new Button();
            this.btnExampleTemplate = new Button();
            this.btnOpenBackups = new Button();
            this.btnGenerate = new Button();
            this.pnlOutput = new Panel();
            this.lblOutputTitle = new Label();
            this.lstOutput = new ListBox();

            this.pnlHeader.SuspendLayout();
            this.pnlForm.SuspendLayout();
            this.tableLayoutPanel1.SuspendLayout();
            this.pnlHeaderLogo.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.picHeaderLogo)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.numStartjaar)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.numEindjaar)).BeginInit();
            this.pnlRootPicker.SuspendLayout();
            this.pnlOutput.SuspendLayout();
            this.SuspendLayout();

            this.pnlHeader.BackColor = Color.White;
            this.pnlHeader.Controls.Add(this.pnlHeaderDivider);
            this.pnlHeader.Controls.Add(this.btnAbout);
            this.pnlHeader.Controls.Add(this.pnlHeaderLogo);
            this.pnlHeader.Controls.Add(this.lblTitle);
            this.pnlHeader.Dock = DockStyle.Top;
            this.pnlHeader.Location = new Point(0, 0);
            this.pnlHeader.Name = "pnlHeader";
            this.pnlHeader.Padding = new Padding(20, 16, 20, 16);
            this.pnlHeader.Size = new Size(800, 84);
            this.pnlHeader.TabIndex = 0;

            this.pnlHeaderDivider.BackColor = Color.FromArgb(220, 228, 236);
            this.pnlHeaderDivider.Dock = DockStyle.Bottom;
            this.pnlHeaderDivider.Location = new Point(0, 82);
            this.pnlHeaderDivider.Name = "pnlHeaderDivider";
            this.pnlHeaderDivider.Size = new Size(800, 2);
            this.pnlHeaderDivider.TabIndex = 3;

            this.pnlHeaderLogo.BackColor = Color.White;
            this.pnlHeaderLogo.Controls.Add(this.picHeaderLogo);
            this.pnlHeaderLogo.Location = new Point(20, 12);
            this.pnlHeaderLogo.Name = "pnlHeaderLogo";
            this.pnlHeaderLogo.Padding = new Padding(5, 4, 5, 4);
            this.pnlHeaderLogo.Size = new Size(166, 52);
            this.pnlHeaderLogo.TabIndex = 2;

            this.picHeaderLogo.BackColor = Color.White;
            this.picHeaderLogo.Location = new Point(5, 4);
            this.picHeaderLogo.Name = "picHeaderLogo";
            this.picHeaderLogo.Size = new Size(156, 44);
            this.picHeaderLogo.SizeMode = PictureBoxSizeMode.Zoom;
            this.picHeaderLogo.TabIndex = 0;
            this.picHeaderLogo.TabStop = false;

            this.lblTitle.AutoSize = false;
            this.lblTitle.Font = new Font("Segoe UI", 16F, FontStyle.Bold, GraphicsUnit.Point);
            this.lblTitle.ForeColor = Color.FromArgb(45, 82, 138);
            this.lblTitle.Location = new Point(214, 18);
            this.lblTitle.Name = "lblTitle";
            this.lblTitle.Size = new Size(360, 32);
            this.lblTitle.TabIndex = 0;
            this.lblTitle.Text = "Mappenstructuur";
            this.lblTitle.TextAlign = ContentAlignment.MiddleCenter;

            this.btnAbout.Anchor = (AnchorStyles.Top | AnchorStyles.Right);
            this.btnAbout.BackColor = Color.White;
            this.btnAbout.FlatAppearance.BorderColor = Color.FromArgb(45, 82, 138);
            this.btnAbout.FlatStyle = FlatStyle.Flat;
            this.btnAbout.Font = new Font("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            this.btnAbout.ForeColor = Color.FromArgb(45, 82, 138);
            this.btnAbout.Location = new Point(710, 23);
            this.btnAbout.Name = "btnAbout";
            this.btnAbout.Size = new Size(68, 28);
            this.btnAbout.TabIndex = 1;
            this.btnAbout.Text = "Over";
            this.btnAbout.UseVisualStyleBackColor = false;
            this.btnAbout.Click += new EventHandler(this.btnAbout_Click);

            this.pnlForm.BackColor = Color.FromArgb(250, 250, 250);
            this.pnlForm.Controls.Add(this.tableLayoutPanel1);
            this.pnlForm.Dock = DockStyle.Top;
            this.pnlForm.Location = new Point(0, 84);
            this.pnlForm.Name = "pnlForm";
            this.pnlForm.Padding = new Padding(25);
            this.pnlForm.Size = new Size(800, 430);
            this.pnlForm.TabIndex = 1;

            this.tableLayoutPanel1.ColumnCount = 2;
            this.tableLayoutPanel1.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 180F));
            this.tableLayoutPanel1.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
            this.tableLayoutPanel1.Controls.Add(this.lblKlantnaam, 0, 0);
            this.tableLayoutPanel1.Controls.Add(this.txtKlantnaam, 1, 0);
            this.tableLayoutPanel1.Controls.Add(this.lblKlantnummer, 0, 1);
            this.tableLayoutPanel1.Controls.Add(this.txtKlantnummer, 1, 1);
            this.tableLayoutPanel1.Controls.Add(this.lblKlantType, 0, 2);
            this.tableLayoutPanel1.Controls.Add(this.cmbKlantType, 1, 2);
            this.tableLayoutPanel1.Controls.Add(this.lblStartjaar, 0, 3);
            this.tableLayoutPanel1.Controls.Add(this.numStartjaar, 1, 3);
            this.tableLayoutPanel1.Controls.Add(this.lblEindjaar, 0, 4);
            this.tableLayoutPanel1.Controls.Add(this.numEindjaar, 1, 4);
            this.tableLayoutPanel1.Controls.Add(this.lblRoot, 0, 5);
            this.tableLayoutPanel1.Controls.Add(this.pnlRootPicker, 1, 5);
            this.tableLayoutPanel1.Controls.Add(this.lblTemplate, 0, 6);
            this.tableLayoutPanel1.Controls.Add(this.pnlTemplateActions, 1, 6);
            this.tableLayoutPanel1.Controls.Add(this.btnGenerate, 1, 7);
            this.tableLayoutPanel1.Dock = DockStyle.Fill;
            this.tableLayoutPanel1.Name = "tableLayoutPanel1";
            this.tableLayoutPanel1.RowCount = 8;
            this.tableLayoutPanel1.RowStyles.Add(new RowStyle(SizeType.Absolute, 40F));
            this.tableLayoutPanel1.RowStyles.Add(new RowStyle(SizeType.Absolute, 40F));
            this.tableLayoutPanel1.RowStyles.Add(new RowStyle(SizeType.Absolute, 40F));
            this.tableLayoutPanel1.RowStyles.Add(new RowStyle(SizeType.Absolute, 40F));
            this.tableLayoutPanel1.RowStyles.Add(new RowStyle(SizeType.Absolute, 40F));
            this.tableLayoutPanel1.RowStyles.Add(new RowStyle(SizeType.Absolute, 50F));
            this.tableLayoutPanel1.RowStyles.Add(new RowStyle(SizeType.Absolute, 40F));
            this.tableLayoutPanel1.RowStyles.Add(new RowStyle(SizeType.Absolute, 54F));
            this.tableLayoutPanel1.Size = new Size(750, 380);
            this.tableLayoutPanel1.TabIndex = 0;

            this.lblKlantnaam.Anchor = AnchorStyles.Left;
            this.lblKlantnaam.AutoSize = true;
            this.lblKlantnaam.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.lblKlantnaam.ForeColor = Color.FromArgb(50, 50, 50);
            this.lblKlantnaam.Location = new Point(3, 12);
            this.lblKlantnaam.Name = "lblKlantnaam";
            this.lblKlantnaam.Size = new Size(79, 17);
            this.lblKlantnaam.TabIndex = 0;
            this.lblKlantnaam.Text = "Klantnaam *";

            this.txtKlantnaam.Anchor = ((AnchorStyles.Top | AnchorStyles.Left) | AnchorStyles.Right);
            this.txtKlantnaam.BorderStyle = BorderStyle.FixedSingle;
            this.txtKlantnaam.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.txtKlantnaam.Location = new Point(183, 8);
            this.txtKlantnaam.Name = "txtKlantnaam";
            this.txtKlantnaam.PlaceholderText = "Verplicht";
            this.txtKlantnaam.Size = new Size(564, 25);
            this.txtKlantnaam.TabIndex = 1;

            this.lblKlantnummer.Anchor = AnchorStyles.Left;
            this.lblKlantnummer.AutoSize = true;
            this.lblKlantnummer.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.lblKlantnummer.ForeColor = Color.FromArgb(50, 50, 50);
            this.lblKlantnummer.Location = new Point(3, 52);
            this.lblKlantnummer.Name = "lblKlantnummer";
            this.lblKlantnummer.Size = new Size(80, 17);
            this.lblKlantnummer.TabIndex = 2;
            this.lblKlantnummer.Text = "Klantnummer";

            this.txtKlantnummer.Anchor = ((AnchorStyles.Top | AnchorStyles.Left) | AnchorStyles.Right);
            this.txtKlantnummer.BorderStyle = BorderStyle.FixedSingle;
            this.txtKlantnummer.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.txtKlantnummer.Location = new Point(183, 48);
            this.txtKlantnummer.Name = "txtKlantnummer";
            this.txtKlantnummer.PlaceholderText = "Optioneel";
            this.txtKlantnummer.Size = new Size(564, 25);
            this.txtKlantnummer.TabIndex = 3;

            this.lblKlantType.Anchor = AnchorStyles.Left;
            this.lblKlantType.AutoSize = true;
            this.lblKlantType.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.lblKlantType.ForeColor = Color.FromArgb(50, 50, 50);
            this.lblKlantType.Location = new Point(3, 92);
            this.lblKlantType.Name = "lblKlantType";
            this.lblKlantType.Size = new Size(63, 17);
            this.lblKlantType.TabIndex = 4;
            this.lblKlantType.Text = "Klanttype";

            this.cmbKlantType.Anchor = ((AnchorStyles.Top | AnchorStyles.Left) | AnchorStyles.Right);
            this.cmbKlantType.DropDownStyle = ComboBoxStyle.DropDownList;
            this.cmbKlantType.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.cmbKlantType.FormattingEnabled = true;
            this.cmbKlantType.Location = new Point(183, 84);
            this.cmbKlantType.Name = "cmbKlantType";
            this.cmbKlantType.Size = new Size(564, 25);
            this.cmbKlantType.TabIndex = 5;

            this.lblStartjaar.Anchor = AnchorStyles.Left;
            this.lblStartjaar.AutoSize = true;
            this.lblStartjaar.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.lblStartjaar.ForeColor = Color.FromArgb(50, 50, 50);
            this.lblStartjaar.Location = new Point(3, 132);
            this.lblStartjaar.Name = "lblStartjaar";
            this.lblStartjaar.Size = new Size(62, 17);
            this.lblStartjaar.TabIndex = 6;
            this.lblStartjaar.Text = "Startjaar";

            this.numStartjaar.Anchor = AnchorStyles.Left;
            this.numStartjaar.BorderStyle = BorderStyle.FixedSingle;
            this.numStartjaar.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.numStartjaar.Location = new Point(183, 128);
            this.numStartjaar.Maximum = new decimal(new int[] { 2100, 0, 0, 0 });
            this.numStartjaar.Minimum = new decimal(new int[] { 1970, 0, 0, 0 });
            this.numStartjaar.Name = "numStartjaar";
            this.numStartjaar.Size = new Size(140, 25);
            this.numStartjaar.TabIndex = 7;
            this.numStartjaar.Value = new decimal(new int[] { 2024, 0, 0, 0 });

            this.lblEindjaar.Anchor = AnchorStyles.Left;
            this.lblEindjaar.AutoSize = true;
            this.lblEindjaar.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.lblEindjaar.ForeColor = Color.FromArgb(50, 50, 50);
            this.lblEindjaar.Location = new Point(3, 172);
            this.lblEindjaar.Name = "lblEindjaar";
            this.lblEindjaar.Size = new Size(60, 17);
            this.lblEindjaar.TabIndex = 8;
            this.lblEindjaar.Text = "Eindjaar";

            this.numEindjaar.Anchor = AnchorStyles.Left;
            this.numEindjaar.BorderStyle = BorderStyle.FixedSingle;
            this.numEindjaar.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.numEindjaar.Location = new Point(183, 168);
            this.numEindjaar.Maximum = new decimal(new int[] { 2100, 0, 0, 0 });
            this.numEindjaar.Minimum = new decimal(new int[] { 1970, 0, 0, 0 });
            this.numEindjaar.Name = "numEindjaar";
            this.numEindjaar.Size = new Size(140, 25);
            this.numEindjaar.TabIndex = 9;
            this.numEindjaar.Value = new decimal(new int[] { 2025, 0, 0, 0 });

            this.lblRoot.Anchor = AnchorStyles.Left;
            this.lblRoot.AutoSize = true;
            this.lblRoot.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.lblRoot.ForeColor = Color.FromArgb(50, 50, 50);
            this.lblRoot.Location = new Point(3, 217);
            this.lblRoot.Name = "lblRoot";
            this.lblRoot.Size = new Size(108, 17);
            this.lblRoot.TabIndex = 10;
            this.lblRoot.Text = "Doelmap (root) *";

            this.pnlRootPicker.Controls.Add(this.btnPickRoot);
            this.pnlRootPicker.Controls.Add(this.lblRootPath);
            this.pnlRootPicker.Dock = DockStyle.Fill;
            this.pnlRootPicker.Location = new Point(183, 208);
            this.pnlRootPicker.Name = "pnlRootPicker";
            this.pnlRootPicker.Size = new Size(564, 50);
            this.pnlRootPicker.TabIndex = 11;

            this.btnPickRoot.BackColor = Color.FromArgb(45, 82, 138);
            this.btnPickRoot.FlatAppearance.BorderColor = Color.FromArgb(30, 60, 110);
            this.btnPickRoot.FlatStyle = FlatStyle.Flat;
            this.btnPickRoot.Font = new Font("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            this.btnPickRoot.ForeColor = Color.White;
            this.btnPickRoot.Location = new Point(0, 11);
            this.btnPickRoot.Name = "btnPickRoot";
            this.btnPickRoot.Size = new Size(104, 28);
            this.btnPickRoot.TabIndex = 0;
            this.btnPickRoot.Text = "Bladeren...";
            this.btnPickRoot.UseVisualStyleBackColor = false;
            this.btnPickRoot.Click += new EventHandler(this.btnPickRoot_Click);

            this.lblRootPath.Anchor = ((AnchorStyles.Top | AnchorStyles.Left) | AnchorStyles.Right);
            this.lblRootPath.AutoEllipsis = true;
            this.lblRootPath.Font = new Font("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            this.lblRootPath.ForeColor = Color.FromArgb(100, 100, 100);
            this.lblRootPath.Location = new Point(110, 13);
            this.lblRootPath.Name = "lblRootPath";
            this.lblRootPath.Size = new Size(454, 17);
            this.lblRootPath.TabIndex = 1;
            this.lblRootPath.Text = "Geen map gekozen";

            this.lblTemplate.Anchor = AnchorStyles.Left;
            this.lblTemplate.AutoSize = true;
            this.lblTemplate.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.lblTemplate.ForeColor = Color.FromArgb(50, 50, 50);
            this.lblTemplate.Location = new Point(3, 272);
            this.lblTemplate.Name = "lblTemplate";
            this.lblTemplate.Size = new Size(63, 17);
            this.lblTemplate.TabIndex = 12;
            this.lblTemplate.Text = "Template";

            this.pnlTemplateActions.Controls.Add(this.btnResetTemplate);
            this.pnlTemplateActions.Controls.Add(this.btnFormatTemplate);
            this.pnlTemplateActions.Controls.Add(this.btnExampleTemplate);
            this.pnlTemplateActions.Controls.Add(this.btnOpenBackups);
            this.pnlTemplateActions.Controls.Add(this.btnEditTemplate);
            this.pnlTemplateActions.Dock = DockStyle.Fill;
            this.pnlTemplateActions.Location = new Point(183, 261);
            this.pnlTemplateActions.Name = "pnlTemplateActions";
            this.pnlTemplateActions.Size = new Size(564, 34);
            this.pnlTemplateActions.TabIndex = 13;

            this.btnEditTemplate.BackColor = Color.FromArgb(45, 82, 138);
            this.btnEditTemplate.FlatAppearance.BorderColor = Color.FromArgb(30, 60, 110);
            this.btnEditTemplate.FlatStyle = FlatStyle.Flat;
            this.btnEditTemplate.Font = new Font("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            this.btnEditTemplate.ForeColor = Color.White;
            this.btnEditTemplate.Location = new Point(0, 3);
            this.btnEditTemplate.Name = "btnEditTemplate";
            this.btnEditTemplate.Size = new Size(104, 28);
            this.btnEditTemplate.TabIndex = 0;
            this.btnEditTemplate.Text = "Template";
            this.btnEditTemplate.UseVisualStyleBackColor = false;
            this.btnEditTemplate.Click += new EventHandler(this.btnEditTemplate_Click);

            this.btnResetTemplate.BackColor = Color.FromArgb(230, 230, 230);
            this.btnResetTemplate.FlatAppearance.BorderColor = Color.FromArgb(180, 180, 180);
            this.btnResetTemplate.FlatStyle = FlatStyle.Flat;
            this.btnResetTemplate.Font = new Font("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            this.btnResetTemplate.ForeColor = Color.FromArgb(50, 50, 50);
            this.btnResetTemplate.Location = new Point(112, 3);
            this.btnResetTemplate.Name = "btnResetTemplate";
            this.btnResetTemplate.Size = new Size(104, 28);
            this.btnResetTemplate.TabIndex = 1;
            this.btnResetTemplate.Text = "Reset";
            this.btnResetTemplate.UseVisualStyleBackColor = false;
            this.btnResetTemplate.Click += new EventHandler(this.btnResetTemplate_Click);

            this.btnFormatTemplate.BackColor = Color.FromArgb(230, 230, 230);
            this.btnFormatTemplate.FlatAppearance.BorderColor = Color.FromArgb(180, 180, 180);
            this.btnFormatTemplate.FlatStyle = FlatStyle.Flat;
            this.btnFormatTemplate.Font = new Font("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            this.btnFormatTemplate.ForeColor = Color.FromArgb(50, 50, 50);
            this.btnFormatTemplate.Location = new Point(224, 3);
            this.btnFormatTemplate.Name = "btnFormatTemplate";
            this.btnFormatTemplate.Size = new Size(104, 28);
            this.btnFormatTemplate.TabIndex = 2;
            this.btnFormatTemplate.Text = "Formatteren";
            this.btnFormatTemplate.UseVisualStyleBackColor = false;
            this.btnFormatTemplate.Click += new EventHandler(this.btnFormatTemplate_Click);

            this.btnExampleTemplate.BackColor = Color.FromArgb(230, 230, 230);
            this.btnExampleTemplate.FlatAppearance.BorderColor = Color.FromArgb(180, 180, 180);
            this.btnExampleTemplate.FlatStyle = FlatStyle.Flat;
            this.btnExampleTemplate.Font = new Font("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            this.btnExampleTemplate.ForeColor = Color.FromArgb(50, 50, 50);
            this.btnExampleTemplate.Location = new Point(336, 3);
            this.btnExampleTemplate.Name = "btnExampleTemplate";
            this.btnExampleTemplate.Size = new Size(104, 28);
            this.btnExampleTemplate.TabIndex = 3;
            this.btnExampleTemplate.Text = "Voorbeeld";
            this.btnExampleTemplate.UseVisualStyleBackColor = false;
            this.btnExampleTemplate.Click += new EventHandler(this.btnExampleTemplate_Click);

            this.btnOpenBackups.BackColor = Color.FromArgb(230, 230, 230);
            this.btnOpenBackups.FlatAppearance.BorderColor = Color.FromArgb(180, 180, 180);
            this.btnOpenBackups.FlatStyle = FlatStyle.Flat;
            this.btnOpenBackups.Font = new Font("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            this.btnOpenBackups.ForeColor = Color.FromArgb(50, 50, 50);
            this.btnOpenBackups.Location = new Point(448, 3);
            this.btnOpenBackups.Name = "btnOpenBackups";
            this.btnOpenBackups.Size = new Size(104, 28);
            this.btnOpenBackups.TabIndex = 4;
            this.btnOpenBackups.Text = "Backups";
            this.btnOpenBackups.UseVisualStyleBackColor = false;
            this.btnOpenBackups.Click += new EventHandler(this.btnOpenBackups_Click);

            this.btnGenerate.Anchor = AnchorStyles.Right;
            this.btnGenerate.BackColor = Color.FromArgb(94, 168, 98);
            this.btnGenerate.FlatAppearance.BorderColor = Color.FromArgb(72, 140, 76);
            this.btnGenerate.FlatStyle = FlatStyle.Flat;
            this.btnGenerate.Font = new Font("Segoe UI", 10F, FontStyle.Bold, GraphicsUnit.Point);
            this.btnGenerate.ForeColor = Color.White;
            this.btnGenerate.Location = new Point(618, 339);
            this.btnGenerate.Name = "btnGenerate";
            this.btnGenerate.Size = new Size(132, 34);
            this.btnGenerate.TabIndex = 14;
            this.btnGenerate.Text = "✓ Aanmaken";
            this.btnGenerate.UseVisualStyleBackColor = false;
            this.btnGenerate.Click += new EventHandler(this.btnGenerate_Click);

            this.pnlOutput.BackColor = Color.FromArgb(240, 240, 240);
            this.pnlOutput.Controls.Add(this.lstOutput);
            this.pnlOutput.Controls.Add(this.lblOutputTitle);
            this.pnlOutput.Dock = DockStyle.Fill;
            this.pnlOutput.Location = new Point(0, 420);
            this.pnlOutput.Name = "pnlOutput";
            this.pnlOutput.Padding = new Padding(25, 15, 25, 25);
            this.pnlOutput.Size = new Size(800, 280);
            this.pnlOutput.TabIndex = 2;

            this.lblOutputTitle.AutoSize = true;
            this.lblOutputTitle.Font = new Font("Segoe UI", 10F, FontStyle.Bold, GraphicsUnit.Point);
            this.lblOutputTitle.ForeColor = Color.FromArgb(50, 50, 50);
            this.lblOutputTitle.Location = new Point(25, 15);
            this.lblOutputTitle.Name = "lblOutputTitle";
            this.lblOutputTitle.Size = new Size(50, 17);
            this.lblOutputTitle.TabIndex = 0;
            this.lblOutputTitle.Text = "Status:";

            this.lstOutput.Anchor = ((AnchorStyles.Top | AnchorStyles.Bottom) | AnchorStyles.Left) | AnchorStyles.Right;
            this.lstOutput.BackColor = Color.White;
            this.lstOutput.BorderStyle = BorderStyle.FixedSingle;
            this.lstOutput.Font = new Font("Consolas", 9F, FontStyle.Regular, GraphicsUnit.Point);
            this.lstOutput.ForeColor = Color.FromArgb(30, 30, 30);
            this.lstOutput.HorizontalScrollbar = true;
            this.lstOutput.ItemHeight = 15;
            this.lstOutput.Location = new Point(25, 35);
            this.lstOutput.Name = "lstOutput";
            this.lstOutput.Size = new Size(750, 190);
            this.lstOutput.TabIndex = 1;

            this.AutoScaleDimensions = new SizeF(7F, 15F);
            this.AutoScaleMode = AutoScaleMode.Font;
            this.BackColor = Color.White;
            this.ClientSize = new Size(800, 700);
            this.Controls.Add(this.pnlOutput);
            this.Controls.Add(this.pnlForm);
            this.Controls.Add(this.pnlHeader);
            this.Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            this.MaximizeBox = false;
            this.MinimumSize = new Size(680, 700);
            this.Name = "MainForm";
            this.StartPosition = FormStartPosition.CenterScreen;
            this.Text = "Mappenstructuur aanmaken";

            this.pnlHeader.ResumeLayout(false);
            this.pnlHeader.PerformLayout();
            this.pnlForm.ResumeLayout(false);
            this.tableLayoutPanel1.ResumeLayout(false);
            this.tableLayoutPanel1.PerformLayout();
            this.pnlHeaderLogo.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.picHeaderLogo)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.numStartjaar)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.numEindjaar)).EndInit();
            this.pnlRootPicker.ResumeLayout(false);
            this.pnlOutput.ResumeLayout(false);
            this.pnlOutput.PerformLayout();
            this.ResumeLayout(false);
        }

        #endregion

        private Panel pnlHeader;
    private Panel pnlHeaderDivider;
    private Panel pnlHeaderLogo;
        private PictureBox picHeaderLogo;
        private Label lblTitle;
        private Button btnAbout;
        private Panel pnlForm;
        private TableLayoutPanel tableLayoutPanel1;
        private Label lblKlantnaam;
        private TextBox txtKlantnaam;
        private Label lblKlantnummer;
        private TextBox txtKlantnummer;
        private Label lblKlantType;
        private ComboBox cmbKlantType;
        private Label lblStartjaar;
        private NumericUpDown numStartjaar;
        private Label lblEindjaar;
        private NumericUpDown numEindjaar;
        private Label lblRoot;
        private Panel pnlRootPicker;
        private Label lblRootPath;
        private Button btnPickRoot;
        private Label lblTemplate;
        private Panel pnlTemplateActions;
        private Button btnEditTemplate;
        private Button btnResetTemplate;
        private Button btnFormatTemplate;
        private Button btnExampleTemplate;
        private Button btnOpenBackups;
        private Button btnGenerate;
        private Panel pnlOutput;
        private Label lblOutputTitle;
        private ListBox lstOutput;
    }
}
