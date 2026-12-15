import PerfectScrollbar from 'react-perfect-scrollbar';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { NavLink, useLocation } from 'react-router-dom';
import { toggleSidebar } from '../../store/themeConfigSlice';
import AnimateHeight from 'react-animate-height';
import { IRootState } from '../../store';
import { useState, useEffect } from 'react';
import IconMenuDashboard from '../../../public/assets/sidebar/Dashboard';
import HRM from '../../../public/assets/sidebar/HRM';
import Inventory from '../../../public/assets/sidebar/Inventory';
import Schedule from '../../../public/assets/sidebar/Schedule';
import Timeprocessing from '../../../public/assets/sidebar/timeprocessing';
import Down from '../../../public/assets/sidebar/IconDownwhite';
import Manageservices from '../../../public/assets/sidebar/Manageservices';
import CRMPermissionIcon from '../../../public/assets/sidebar/CRMPermissions';
import Reports from '../../../public/assets/sidebar/Reports';
import Managesite from '../../../public/assets/sidebar/Managesite';
import QdosSettingIcon from '../../../public/assets/sidebar/setting';
type MenuItem = { to: string; label: string; Icon: any };

// Admin navigation, one section per Qdos service (as in the backend):
// Restaurant, Shop, Ride, Parcel, Hire a Pilot — then shared admin areas.
// Orders / rides are one backend list each, filtered by ?type= (orderType / bookingType).
const ADMIN_MENU: { title: string; Icon: any; items: MenuItem[] }[] = [
    {
        title: 'Restaurant',
        Icon: Inventory,
        items: [
            { to: '/qdos/restaurants', label: 'Restaurants', Icon: Inventory },
            { to: '/qdos/orders?type=FOOD', label: 'Restaurant Orders', Icon: Timeprocessing },
        ],
    },
    {
        title: 'Shop',
        Icon: Managesite,
        items: [
            { to: '/qdos/shops', label: 'Shops', Icon: Inventory },
            { to: '/qdos/grocery-categories', label: 'Grocery Categories', Icon: Inventory },
            { to: '/qdos/orders?type=GROCERY', label: 'Shop Orders', Icon: Timeprocessing },
        ],
    },
    {
        title: 'Ride',
        Icon: Timeprocessing,
        items: [
            { to: '/qdos/rides?type=PASSENGER', label: 'Rides', Icon: Timeprocessing },
            { to: '/qdos/ride-fares', label: 'Ride Fares', Icon: Schedule },
        ],
    },
    {
        title: 'Parcel',
        Icon: Schedule,
        items: [
            { to: '/qdos/rides?type=PARCEL', label: 'Parcels', Icon: Timeprocessing },
            { to: '/qdos/parcel-pricing', label: 'Parcel Pricing', Icon: Schedule },
        ],
    },
    {
        title: 'Hire a Pilot',
        Icon: HRM,
        items: [
            { to: '/qdos/pilot-bookings', label: 'Pilot Bookings', Icon: Reports },
            { to: '/qdos/pilot-live', label: 'Pilot Live', Icon: Managesite },
            { to: '/qdos/pilot-approvals', label: 'Pilot Approvals', Icon: Managesite },
            { to: '/qdos/pilot-pricing', label: 'Pilot Pricing', Icon: Schedule },
        ],
    },
    {
        title: 'Riders',
        Icon: Managesite,
        items: [
            { to: '/qdos/riders', label: 'Riders', Icon: Managesite },
            { to: '/qdos/rider-plans', label: 'Rider Plans', Icon: Timeprocessing },
            { to: '/qdos/payouts', label: 'Rider Payouts', Icon: Reports },
        ],
    },
    {
        title: 'Customers',
        Icon: CRMPermissionIcon,
        items: [
            { to: '/qdos/users', label: 'Users', Icon: Reports },
            { to: '/qdos/support', label: 'Help & Support', Icon: CRMPermissionIcon },
            { to: '/qdos/notifications', label: 'Notifications', Icon: Schedule },
        ],
    },
    {
        title: 'Finance & Marketing',
        Icon: Reports,
        items: [
            { to: '/qdos/payments', label: 'Payments & Refunds', Icon: Reports },
            { to: '/qdos/wallet', label: 'Platform Wallet', Icon: CRMPermissionIcon },
            { to: '/qdos/coupons', label: 'Coupons', Icon: HRM },
            { to: '/qdos/advertisements', label: 'Banners & Ads', Icon: Reports },
        ],
    },
    {
        title: 'Platform',
        Icon: QdosSettingIcon,
        items: [
            { to: '/qdos/locations', label: 'Locations', Icon: Managesite },
            { to: '/qdos/delivery-surge', label: 'Surge Pricing', Icon: Reports },
            { to: '/qdos/general-info', label: 'General Info', Icon: Managesite },
            { to: '/qdos/settings', label: 'Platform Settings', Icon: QdosSettingIcon },
            { to: '/qdos/admins', label: 'Admins', Icon: Manageservices },
        ],
    },
];

// A link is active only when both its path and its ?type= match the current URL,
// so "Restaurant Orders" and "Shop Orders" don't light up together.
const isItemActive = (to: string, pathname: string, search: string) => {
    const [path, query = ''] = to.split('?');
    if (!(pathname === path || pathname.startsWith(path + '/'))) return false;
    const want = new URLSearchParams(query).get('type');
    return (new URLSearchParams(search).get('type') || null) === want;
};

const Sidebar = () => {
    const [currentMenu, setCurrentMenu] = useState<string>('');
    const [errorSubMenu, setErrorSubMenu] = useState(false);
    // one admin section open at a time (accordion)
    const [openSection, setOpenSection] = useState<string>('');
    const userRole = localStorage.getItem('userRole');

    const themeConfig = useSelector((state: IRootState) => state.themeConfig);
    const semidark = useSelector((state: IRootState) => state.themeConfig.semidark);
    interface Company {
        logo: string;
    }

    const location = useLocation();
    const dispatch = useDispatch();
    const { t } = useTranslation();
    const toggleMenu = (value: string) => {
        setCurrentMenu((oldValue) => {
            return oldValue === value ? '' : value;
        });
    };

    useEffect(() => {
        const selector = document.querySelector('.sidebar ul a[href="' + window.location.pathname + '"]');
        if (selector) {
            selector.classList.add('active');
            const ul: any = selector.closest('ul.sub-menu');
            if (ul) {
                let ele: any = ul.closest('li.menu').querySelectorAll('.nav-link') || [];
                if (ele.length) {
                    ele = ele[0];
                    setTimeout(() => {
                        ele.click();
                    });
                }
            }
        }
    }, []);

    // auto-expand the section that contains the current page
    useEffect(() => {
        const match = ADMIN_MENU.find((sec) => sec.items.some((i) => isItemActive(i.to, location.pathname, location.search)));
        if (match) setOpenSection(match.title);
    }, [location.pathname, location.search]);

    useEffect(() => {
        if (window.innerWidth < 1024 && themeConfig.sidebar) {
            dispatch(toggleSidebar());
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location]);
    return (
        <div className={semidark ? 'dark' : ''}>
            <nav
                className={`sidebar fixed min-h-screen h-full top-0 bottom-0 w-[260px] shadow-[5px_0_25px_0_rgba(94,92,154,0.1)] z-50 transition-all duration-300  ${
                    semidark ? 'text-white-dark' : ''
                }`}
            >
                <div className="bg-[url(/assets/images/sidebar_bg.png)] dark:bg-black h-full">
                    <div className="flex justify-center items-center px-4 py-3">
                        {/* <NavLink to="/" className="main-logo flex items-center shrink-0">
                            {activeCompanyData?.logo ? (
                                <img className="w-[140px]" src={activeCompanyData.logo} alt="logo" />
                            ) : null}
                        </NavLink> */}

                        <img className="w-[140px]" src="/assets/images/qdos-logo.svg" alt="Qdos" />
                    </div>
                    <PerfectScrollbar className="h-[calc(100vh-80px)] relative">
                        <ul className="relative font-semibold space-y-0.5 p-4 py-0">
                            <li className="nav-item">
                                <ul>
                                    <li className="nav-item">
                                        <NavLink to="/dashboard" className="group" onClick={() => toggleMenu('')}>
                                            <div className="flex items-center">
                                                <IconMenuDashboard className="group-hover:!text-[#A1AEC0] shrink-0 text-[#A1AEC0]" />
                                                <span className="ltr:pl-3 rtl:pr-3 sidebartext">{t('Dashboard')}</span>
                                            </div>
                                        </NavLink>
                                    </li>

                                    {userRole === 'admin' &&
                                        ADMIN_MENU.map((section) => {
                                            const isOpen = openSection === section.title;
                                            const hasActive = section.items.some((i) => isItemActive(i.to, location.pathname, location.search));
                                            const SectionIcon = section.Icon;
                                            return (
                                                <li key={section.title} className="menu nav-item">
                                                    <button
                                                        type="button"
                                                        className={`${hasActive ? 'active' : ''} group w-full flex items-center justify-between`}
                                                        onClick={() => setOpenSection((old) => (old === section.title ? '' : section.title))}
                                                    >
                                                        <div className="flex items-center">
                                                            <SectionIcon className="group-hover:!text-[#A1AEC0] shrink-0 text-[#A1AEC0]" />
                                                            <span className="ltr:pl-3 rtl:pr-3 sidebartext">{t(section.title)}</span>
                                                        </div>
                                                        <div className={`transition-transform duration-300 ${isOpen ? '' : 'rtl:rotate-90 -rotate-90'}`}>
                                                            <Down className="IconCaretDown" />
                                                        </div>
                                                    </button>

                                                    <AnimateHeight duration={300} height={isOpen ? 'auto' : 0}>
                                                        <ul className="ltr:ml-4 rtl:mr-4 ltr:pl-2 rtl:pr-2 ltr:border-l rtl:border-r border-white/10 my-1">
                                                            {section.items.map(({ to, label, Icon }) => (
                                                                <li key={to} className="nav-item">
                                                                    <NavLink to={to} className={() => `group ${isItemActive(to, location.pathname, location.search) ? 'active' : ''}`}>
                                                                        <div className="flex items-center">
                                                                            <Icon className="group-hover:!text-[#A1AEC0] shrink-0 text-[#A1AEC0]" />
                                                                            <span className="ltr:pl-3 rtl:pr-3 sidebartext">{t(label)}</span>
                                                                        </div>
                                                                    </NavLink>
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    </AnimateHeight>
                                                </li>
                                            );
                                        })}

                                    {/* <li className="menu nav-item">
                                            <button type="button" className={`${currentMenu === 'Manage Site' ? 'active' : ''} nav-link group w-full`} onClick={() => toggleMenu('Manage Site')}>
                                                <div className="flex items-center">
                                                    <HRM className="group-hover:!text-primary shrink-0" />
                                                    <span className="ltr:pl-3 rtl:pr-3 text-black dark:text-[#506690] dark:group-hover:text-white-dark">
                                                        {t('Manage Site')}
                                                    </span>
                                                </div>

                                                <div className={currentMenu !== 'Manage Site' ? 'rtl:rotate-180 -rotate-180' : ''}>
                                                    <Down className='IconCaretDown' />
                                                </div>
                                            </button>

                                            <AnimateHeight duration={300} height={currentMenu === 'Manage Site' ? 'auto' : 0}>
                                                <ul className="sub-menu text-gray-500">
                                                    <li>
                                                        <NavLink to="/manage_customer">{t('Customers')}</NavLink>
                                                    </li>
                                                    <li>
                                                        <NavLink to="/manage_site">{t('Sites')}</NavLink>
                                                    </li>

                                                </ul>
                                            </AnimateHeight>
                                        </li> */}

                                    {/* 
                                        <li className="nav-item">
                                            <NavLink to="/manage_services" className="group" onClick={() => toggleMenu('')}>
                                                <div className="flex items-center">
                                                    <Manageservices className="group-hover:shrink-0 " />
                                                    <span className="ltr:pl-3 rtl:pr-3 sidebartext">{t('Manage Services')}</span>
                                                </div>
                                            </NavLink>
                                        </li> */}

                                    <li className="nav-item">
                                        <NavLink to="/crm-permissions" className="group" onClick={() => toggleMenu('')}>
                                            <div className="flex items-center">
                                                <CRMPermissionIcon className="group-hover:shrink-0 " />
                                                <span className="ltr:pl-3 rtl:pr-3 sidebartext">{t('Settings')}</span>
                                            </div>
                                        </NavLink>
                                    </li>

                                    {/* <li className="nav-item">
                                            <NavLink to="/guard/shift" className="group" onClick={() => toggleMenu('')}>
                                                <div className="flex items-center">
                                                    <Schedule className="group-hover:!text-[#A1AEC0] shrink-0 text-[#A1AEC0]" />
                                                    <span className="ltr:pl-3 rtl:pr-3 sidebartext">{t('Guard Shifts')}</span>
                                                </div>
                                            </NavLink>
                                        </li>
                                */}

                                    {/*                            
                                        <li className="nav-item">
                                            <NavLink to="/clock" className="group" onClick={() => toggleMenu('')}>
                                                <div className="flex items-center">
                                                    <HRM className="group-hover:!text-[#A1AEC0] shrink-0 text-[#A1AEC0]" />
                                                    <span className="ltr:pl-3 rtl:pr-3 sidebartext">{t('Clock IN/OUT')}</span>
                                                </div>
                                            </NavLink>
                                        </li> */}

                                    {/* <li className="menu nav-item">
                                        <button type="button" className={`${currentMenu === 'Setting' ? 'active' : ''} nav-link group w-full`} onClick={() => toggleMenu('Setting')}>
                                            <div className="flex items-center">
                                                <Setting className="group-hover:shrink-0 " />
                                                <span className="ltr:pl-3 rtl:pr-3 text-black dark:text-[#506690] dark:group-hover:text-white-dark">{t('Setting')}</span>
                                            </div>

                                            <div className={currentMenu !== 'Setting' ? 'rtl:rotate-180 -rotate-180' : ''}>
                                                <Down className='IconCaretDown' />
                                            </div>
                                        </button>

                                        <AnimateHeight duration={300} height={currentMenu === 'Setting' ? 'auto' : 0}>
                                            <ul className="sub-menu text-gray-500">
                                                <li>
                                                    <NavLink to="/Forms">{t('Forms')}</NavLink>
                                                </li>
                                            </ul>
                                        </AnimateHeight>
                                    </li> */}
                                </ul>
                            </li>
                        </ul>
                    </PerfectScrollbar>
                </div>
            </nav>
        </div>
    );
};

export default Sidebar;
