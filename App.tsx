
import React, { useState, useEffect, useCallback, useRef } from 'react';
// FIX: LanguageCode is not exported from translations, moved to import from types.
import { Language, translations, Translation } from './constants/translations';
import { checklistData, ChecklistCategory } from './constants/checklistData';
import { ReportInfo, ChecklistAnswers, ValidationErrors, GeneratedReport, LanguageCode } from './types';
import LanguageSelector from './components/LanguageSelector';
import ReportInfoForm from './components/ReportInfoForm';
import Checklist from './components/Checklist';
import ReportPreview from './components/ReportPreview';
import ValidationErrorModal from './components/ValidationErrorModal';
import { FaFileSignature, FaDownload } from 'react-icons/fa';
import { LanguageContext } from './contexts/LanguageContext';

// Declare global properties on the Window interface for CDN scripts
declare global {
  interface Window {
    jspdf: any;
    html2canvas: any;
  }
}


const App: React.FC = () => {
  const [language, setLanguage] = useState<LanguageCode>('zh-TW');
  
  const getInitialReportInfo = (): ReportInfo => ({
    checkDate: new Date().toISOString().split('T')[0],
    inspector: '',
    dormitoryName: '',
    dormitoryManagement: '',
  });

  const getInitialChecklistAnswers = (): ChecklistAnswers => {
    const answers: ChecklistAnswers = {};
    checklistData.forEach(category => {
      category.items.forEach(item => {
        answers[item.id] = {
          status: null,
          remarks: '',
          correctiveAction: '',
          responsiblePerson: '',
          targetDate: '',
          actionStatus: 'pending',
        };
      });
    });
    return answers;
  };

  const [reportInfo, setReportInfo] = useState<ReportInfo>(getInitialReportInfo);
  const [checklistAnswers, setChecklistAnswers] = useState<ChecklistAnswers>(getInitialChecklistAnswers);
  const [validationErrors, setValidationErrors] = useState<ValidationErrors>({});
  const [showErrorModal, setShowErrorModal] = useState<boolean>(false);
  const [errorMessages, setErrorMessages] = useState<string[]>([]);
  const [generatedReport, setGeneratedReport] = useState<GeneratedReport | null>(null);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  
  const reportPreviewRef = useRef<HTMLDivElement>(null);
  
  const t = useCallback((key: keyof Translation, replacements?: Record<string, string | number>): string => {
    const applyReplacements = (text: string): string => {
        if (!replacements) return text;
        let result = text;
        for (const placeholder in replacements) {
            const regex = new RegExp(`\\{${placeholder}\\}`, 'g');
            result = result.replace(regex, String(replacements[placeholder]));
        }
        return result;
    };

    const selectedLangText = applyReplacements(translations[language][key] || String(key));

    if (language === 'zh-TW') {
        return selectedLangText;
    }

    const chineseText = applyReplacements(translations['zh-TW'][key] || String(key));

    if (selectedLangText === chineseText) {
        return selectedLangText;
    }

    return `${selectedLangText} (${chineseText})`;
  }, [language]);


  const handleValidation = (): string[] => {
    const errors: string[] = [];
    const newValidationErrors: ValidationErrors = {};

    // Validate Report Info
    Object.keys(reportInfo).forEach(key => {
        const fieldKey = key as keyof ReportInfo;
        if (fieldKey !== 'reportNo' && !reportInfo[fieldKey]) {
            errors.push(t(fieldKey as keyof Translation));
            newValidationErrors[fieldKey] = true;
        }
    });

    // Validate Checklist
    Object.keys(checklistAnswers).forEach(itemId => {
        const item = checklistAnswers[itemId];
        if (item.status === null) {
            errors.push(`${t('checklistTitle')} (${itemId}): ${t('status')}`);
            newValidationErrors[itemId] = true;
        } else if (item.status === 'N') {
            if (!item.correctiveAction) {
                errors.push(`${t('checklistTitle')} (${itemId}): ${t('correctiveAction')}`);
                newValidationErrors[`${itemId}-correctiveAction`] = true;
            }
            if (!item.responsiblePerson) {
                errors.push(`${t('checklistTitle')} (${itemId}): ${t('responsiblePerson')}`);
                newValidationErrors[`${itemId}-responsiblePerson`] = true;
            }
            if (!item.targetDate) {
                errors.push(`${t('checklistTitle')} (${itemId}): ${t('targetDate')}`);
                newValidationErrors[`${itemId}-targetDate`] = true;
            }
        }
    });

    setValidationErrors(newValidationErrors);
    return errors;
  }

  const handleGenerateReport = () => {
    const messages = handleValidation();
    if (messages.length > 0) {
        setErrorMessages(messages);
        setShowErrorModal(true);
        setGeneratedReport(null);
    } else {
        setErrorMessages([]);
        setShowErrorModal(false);
        const reportNumber = `${reportInfo.checkDate.replace(/-/g, '')}-DORM-001`;
        const report: GeneratedReport = {
            reportInfo: { ...reportInfo, reportNo: reportNumber },
            checklistAnswers: { ...checklistAnswers },
        };
        setGeneratedReport(report);
    }
  };

  const handleDownloadReport = async () => {
    if (!reportPreviewRef.current || typeof window.html2canvas === 'undefined' || typeof window.jspdf === 'undefined') {
        console.error("PDF generation libraries not loaded.");
        alert("PDF generation libraries not loaded. Please try again in a moment.");
        return;
    }
    setIsDownloading(true);

    try {
        const canvas = await window.html2canvas(reportPreviewRef.current, {
            scale: 2, // Use a higher scale for better resolution
            useCORS: true, 
        });
        const imgData = canvas.toDataURL('image/png');

        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF({
            orientation: 'p',
            unit: 'mm',
            format: 'a4',
        });

        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = pdf.internal.pageSize.getHeight();
        const canvasWidth = canvas.width;
        const canvasHeight = canvas.height;
        
        // A4 page is 210mm x 297mm. 
        const canvasAspectRatio = canvasWidth / canvasHeight;
        
        let imgWidth = pdfWidth;
        let imgHeight = imgWidth / canvasAspectRatio;
        
        let heightLeft = imgHeight;
        let position = 0;

        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
        heightLeft -= pdfHeight;

        while (heightLeft > 0) {
            position = -heightLeft;
            pdf.addPage();
            pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
            heightLeft -= pdfHeight;
        }

        pdf.save(`dormitory-assessment-report-${reportInfo.checkDate || 'report'}.pdf`);
    } catch (error) {
        console.error("Error generating PDF:", error);
        alert("Sorry, there was an error generating the PDF.");
    } finally {
        setIsDownloading(false);
    }
  };

  useEffect(() => {
    if (generatedReport) {
      reportPreviewRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [generatedReport]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      <div className="container mx-auto p-4 sm:p-6 md:p-8 font-sans">
        <header className="bg-white shadow-md rounded-xl p-6 mb-8">
          <div className="flex flex-col md:flex-row justify-between items-center space-y-4 md:space-y-0">
            <div className="flex items-center space-x-4">
               <FaFileSignature className="text-4xl text-blue-600" />
               <div className="text-center md:text-left">
                  <h1 className="text-2xl md:text-3xl font-bold text-gray-800">{t('title')}</h1>
                  <p className="text-gray-500">{t('subtitle')}</p>
                </div>
            </div>
            <LanguageSelector />
          </div>
        </header>

        <main className="space-y-8">
          <ReportInfoForm
            reportInfo={reportInfo}
            setReportInfo={setReportInfo}
            validationErrors={validationErrors}
          />
          <Checklist
            checklistAnswers={checklistAnswers}
            setChecklistAnswers={setChecklistAnswers}
            validationErrors={validationErrors}
          />
          
          <div className="flex justify-center">
            <button
              onClick={handleGenerateReport}
              className="bg-blue-600 text-white font-bold py-3 px-8 rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-50 transition-transform transform hover:scale-105 w-full sm:w-auto"
            >
              {t('generateReportButton')}
            </button>
          </div>
        </main>

        {generatedReport && (
          <div className="mt-12">
            <div className="flex justify-end mb-4 space-x-2">
                 <button
                  onClick={handleDownloadReport}
                  disabled={isDownloading}
                  className="bg-green-500 text-white font-bold py-2 px-6 rounded-lg hover:bg-green-600 focus:outline-none focus:ring-2 focus:ring-green-400 focus:ring-opacity-50 transition-transform transform hover:scale-105 disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center space-x-2"
                >
                  {isDownloading ? (
                    <>
                      <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      <span>{t('downloading')}</span>
                    </>
                  ) : (
                    <>
                      <FaDownload />
                      <span>{t('downloadReportButton')}</span>
                    </>
                  )}
                </button>
            </div>
            
            <div ref={reportPreviewRef}>
              <ReportPreview report={generatedReport} />
            </div>

          </div>
        )}

        {showErrorModal && (
          <ValidationErrorModal onClose={() => setShowErrorModal(false)} errorFields={errorMessages} />
        )}
      </div>
    </LanguageContext.Provider>
  );
};

export default App;
